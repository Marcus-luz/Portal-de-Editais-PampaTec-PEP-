import { BadRequestException, ConflictException, Injectable } from '@nestjs/common'
import { DataSource, EntityManager, QueryFailedError } from 'typeorm'
import type { AuthUser } from '../auth/auth.types'
import { AcessoDoAvaliadorService } from '../avaliadores/acesso.service'
import { aparar } from '../common/texto'
import { Avaliacao } from '../database/entities/avaliacao.entity'
import { PlanoDeNegocio } from '../database/entities/plano-de-negocio.entity'
import { StatusProposta } from '../database/enums'
import type { RegistrarAvaliacaoDto } from './dto/registrar-avaliacao.dto'
import { RUBRICA, TAMANHO_MAXIMO_DO_PARECER } from './rubrica'
import { RubricaService } from './rubrica.service'

export interface AvaliacaoRegistrada {
  id: string
  rubricaId: string
  /** Nota de cada critério; `null` no que ainda não foi preenchido. */
  notas: Record<string, number | null>
  /** Pontuação total na escala da rubrica; nula enquanto faltar nota. */
  pontuacaoTotal: number | null
  parecer: string | null
  finalizada: boolean
  avaliadoEm: Date | null
  atualizadoEm: Date
}

export interface FormularioDeAvaliacao {
  rubrica: Awaited<ReturnType<RubricaService['consultar']>>
  /** A avaliação do próprio avaliador, se já existir. */
  avaliacao: AvaliacaoRegistrada | null
  /** O avaliador pode registrar a avaliação agora. */
  podeAvaliar: boolean
}

/** Avaliação finalizada, com quem avaliou; usada na consolidação. */
export interface AvaliacaoFinalizada extends AvaliacaoRegistrada {
  avaliadorId: string
}

function ehViolacaoDeUnicidade(erro: unknown): boolean {
  return (
    erro instanceof QueryFailedError &&
    (erro.driverError as { code?: string } | undefined)?.code === '23505'
  )
}

/**
 * Avaliação individual da proposta pelo avaliador designado (RF10, RF11).
 * As notas são conferidas contra a rubrica e a pontuação é calculada aqui.
 * Enquanto é rascunho a avaliação pode ficar incompleta e ser salva de novo;
 * depois de finalizada, não muda mais.
 */
@Injectable()
export class AvaliacaoService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly acesso: AcessoDoAvaliadorService,
    private readonly rubricas?: RubricaService,
  ) {}

  private async rubricaAtual(planoId?: string): Promise<{
    id: string
    nome: string
    pontuacaoMaxima: number
    criterios: Array<{ id: string; nome: string; descricao: string; peso: number; notaMinima: number; notaMaxima: number }>
    atualizadoEm: Date
  }> {
    if (this.rubricas) return this.rubricas.consultar()
    return {
      id: RUBRICA.id,
      nome: RUBRICA.nome,
      pontuacaoMaxima: RUBRICA.pontuacaoMaxima,
      criterios: RUBRICA.criterios.map((criterio) => ({ ...criterio })),
      atualizadoEm: new Date(),
    }
  }

  private rubricaDoPlano(plano: PlanoDeNegocio | null): {
    id: string
    nome: string
    pontuacaoMaxima: number
    pontuacaoMinimaAprovacao?: number
    criterios: Array<{ id: string; nome: string; descricao: string; peso: number; notaMinima: number; notaMaxima: number }>
    atualizadoEm: Date
  } {
    const rubrica = plano?.edital?.rubrica as {
      id?: string
      nome?: string
      pontuacaoMaxima?: number
      pontuacaoMinimaAprovacao?: number
      criterios?: Array<{ id: string; nome: string; descricao: string; peso: number; notaMinima: number; notaMaxima: number }>
    } | null
    if (rubrica?.nome && Array.isArray(rubrica.criterios) && rubrica.criterios.length) {
      return {
        id: rubrica.id ?? plano?.editalId ?? 'edital-rubrica',
        nome: rubrica.nome,
        pontuacaoMaxima: rubrica.pontuacaoMaxima ?? 5,
        pontuacaoMinimaAprovacao: rubrica.pontuacaoMinimaAprovacao,
        criterios: rubrica.criterios,
        atualizadoEm: new Date(),
      }
    }
    return this.rubricaPadraoFallback()
  }

  private rubricaPadraoFallback() {
    return {
      id: RUBRICA.id,
      nome: RUBRICA.nome,
      pontuacaoMaxima: RUBRICA.pontuacaoMaxima,
      criterios: RUBRICA.criterios.map((criterio) => ({ ...criterio })),
      atualizadoEm: new Date(),
    }
  }

  async obterRubrica(planoId: string, manager: EntityManager = this.dataSource.manager) {
    const plano = await manager.findOne(PlanoDeNegocio, {
      where: { id: planoId },
      relations: { edital: true },
    })
    return this.rubricaDoPlano(plano)
  }

  /** Rubrica e a avaliação do próprio avaliador para a proposta designada. */
  async consultar(planoId: string, usuario: AuthUser): Promise<FormularioDeAvaliacao> {
    const manager = this.dataSource.manager
    const designacao = await this.acesso.exigirDesignacao(planoId, usuario, manager)
    const plano = await manager.findOne(PlanoDeNegocio, { where: { id: planoId }, relations: { edital: true } })
    const avaliacao = await manager.findOne(Avaliacao, {
      where: { planoDeNegocioId: planoId, avaliadorId: designacao.avaliadorId },
    })
    const finalizada = Boolean(avaliacao && !avaliacao.statusRascunho)
    return {
      rubrica: this.rubricaDoPlano(plano),
      avaliacao: avaliacao ? descrever(avaliacao) : null,
      podeAvaliar: plano?.status === StatusProposta.EM_AVALIACAO && !finalizada,
    }
  }

  /**
   * Registra a avaliação definitiva: todas as notas e o parecer. Exige
   * designação ativa e proposta em avaliação; não aceita uma segunda
   * avaliação do mesmo avaliador para a mesma proposta.
   */
  async finalizar(
    planoId: string,
    dto: RegistrarAvaliacaoDto,
    usuario: AuthUser,
  ): Promise<AvaliacaoRegistrada> {
    try {
      return await this.dataSource.transaction(async (manager) => {
        // A proposta é bloqueada antes de conferir a designação: remover um
        // avaliador usa o mesmo bloqueio, então a designação conferida aqui
        // continua valendo até a avaliação ser gravada.
        const plano = await manager.findOne(PlanoDeNegocio, {
          where: { id: planoId },
          lock: { mode: 'pessimistic_write' },
          relations: { edital: true },
          relationLoadStrategy: 'query',
        })
        const rubrica = this.rubricaDoPlano(plano)
        const { notas, erros } = conferirNotasDaRubrica(rubrica, dto.notas ?? {}, true)
        const parecer = aparar(dto.parecer ?? '')
        if (!parecer) erros.push('Escreva o parecer descritivo.')
        if (parecer.length > TAMANHO_MAXIMO_DO_PARECER) {
          erros.push(`O parecer deve ter no máximo ${TAMANHO_MAXIMO_DO_PARECER} caracteres.`)
        }
        if (erros.length > 0) throw new BadRequestException(erros)
        const completas = notas as Record<string, number>
        const designacao = await this.acesso.exigirDesignacao(planoId, usuario, manager)
        const existente = await this.exigirEdicao(manager, plano, designacao.avaliadorId)

        const dados = {
          rubricaId: rubrica.id,
          rubricaSnapshot: rubrica,
          notasJson: completas,
          ...colunasDasNotas(completas),
          notaTotal: pontuacaoTotalDaRubrica(rubrica, completas).toFixed(2),
          parecerDescritivo: parecer,
          statusRascunho: false,
          avaliadoEm: new Date(),
        }
        const avaliacao = existente
          ? await manager.save(Object.assign(existente, dados))
          : await manager.save(
              manager.create(Avaliacao, {
                planoDeNegocioId: planoId,
                avaliadorId: designacao.avaliadorId,
                ...dados,
              }),
            )
        return descrever(avaliacao)
      })
    } catch (erro) {
      // Dois envios simultâneos: o segundo esbarra na chave única.
      if (ehViolacaoDeUnicidade(erro)) {
        throw new ConflictException('Você já enviou a avaliação desta proposta.')
      }
      throw erro
    }
  }

  /**
   * Salva a avaliação como rascunho (RF25): aceita notas e parecer
   * incompletos, mas confere os tipos e os limites do que foi informado. O
   * rascunho é um só por avaliador e proposta, e cada salvamento o substitui
   * pelo que foi enviado. Não finaliza nem altera avaliação já enviada.
   */
  async salvarRascunho(
    planoId: string,
    dto: RegistrarAvaliacaoDto,
    usuario: AuthUser,
  ): Promise<AvaliacaoRegistrada> {
    try {
      return await this.dataSource.transaction(async (manager) => {
        const plano = await manager.findOne(PlanoDeNegocio, {
          where: { id: planoId },
          lock: { mode: 'pessimistic_write' },
          relations: { edital: true },
          relationLoadStrategy: 'query',
        })
        const rubrica = this.rubricaDoPlano(plano)
        const { notas, erros } = conferirNotasDaRubrica(rubrica, dto.notas ?? {}, false)
        const parecer = aparar(dto.parecer ?? '')
        if (parecer.length > TAMANHO_MAXIMO_DO_PARECER) {
          erros.push(`O parecer deve ter no máximo ${TAMANHO_MAXIMO_DO_PARECER} caracteres.`)
        }
        if (erros.length > 0) throw new BadRequestException(erros)
        const completas = rubrica.criterios.every(({ id }) => notas[id] !== undefined)
        const designacao = await this.acesso.exigirDesignacao(planoId, usuario, manager)
        const existente = await this.exigirEdicao(manager, plano, designacao.avaliadorId)

        const dados = {
          rubricaId: rubrica.id,
          rubricaSnapshot: rubrica,
          notasJson: notas,
          ...colunasDasNotas(notas),
          // O total só existe quando todos os critérios têm nota.
          notaTotal: completas ? pontuacaoTotalDaRubrica(rubrica, notas as Record<string, number>).toFixed(2) : null,
          parecerDescritivo: parecer || null,
          statusRascunho: true,
          avaliadoEm: null,
        }
        const avaliacao = existente
          ? await manager.save(Object.assign(existente, dados))
          : await manager.save(
              manager.create(Avaliacao, {
                planoDeNegocioId: planoId,
                avaliadorId: designacao.avaliadorId,
                ...dados,
              }),
            )
        return descrever(avaliacao)
      })
    } catch (erro) {
      if (ehViolacaoDeUnicidade(erro)) {
        throw new ConflictException('Não foi possível salvar o rascunho. Tente de novo.')
      }
      throw erro
    }
  }

  /**
   * Avaliações finalizadas da proposta, para a consolidação (rascunhos não
   * entram). Sem verificação de acesso: quem chama já a fez.
   */
  async finalizadasDaProposta(
    planoId: string,
    manager: EntityManager = this.dataSource.manager,
  ): Promise<AvaliacaoFinalizada[]> {
    const avaliacoes = await manager.find(Avaliacao, {
      where: { planoDeNegocioId: planoId, statusRascunho: false },
      order: { avaliadoEm: 'ASC' },
    })
    return avaliacoes.map((avaliacao) => ({ ...descrever(avaliacao), avaliadorId: avaliacao.avaliadorId }))
  }

  /**
   * Avaliação que o avaliador ainda pode gravar: a proposta precisa estar em
   * avaliação e a avaliação dele não pode estar finalizada. Recebe a
   * proposta já bloqueada por quem chama.
   */
  private async exigirEdicao(
    manager: EntityManager,
    plano: PlanoDeNegocio | null,
    avaliadorId: string,
  ): Promise<Avaliacao | null> {
    if (plano?.status !== StatusProposta.EM_AVALIACAO) {
      throw new ConflictException('Esta proposta não está em avaliação.')
    }
    const existente = await manager.findOne(Avaliacao, {
      where: { planoDeNegocioId: plano.id, avaliadorId },
    })
    if (existente && !existente.statusRascunho) {
      throw new ConflictException('Você já enviou a avaliação desta proposta.')
    }
    return existente
  }
}

function colunasDasNotas(notas: Record<string, number | null>): Partial<{
  notaInovacao: number | null
  notaModeloNegocio: number | null
  notaEquipe: number | null
  notaImpacto: number | null
  notaViabilidade: number | null
}> {
  const notaLegada = (nota: number | null | undefined) =>
    nota != null && nota <= 5 ? nota : null

  return {
    notaInovacao: notaLegada(notas.inovacao),
    notaModeloNegocio: notaLegada(notas.modeloNegocio),
    notaEquipe: notaLegada(notas.equipe),
    notaImpacto: notaLegada(notas.impacto),
    notaViabilidade: notaLegada(notas.viabilidade),
  }
}

function descrever(avaliacao: Avaliacao): AvaliacaoRegistrada {
  const snapshot = avaliacao.rubricaSnapshot as {
    criterios?: Array<{ id: string }>
  } | null
  const ids = snapshot?.criterios?.map(({ id }) => id) ?? ['inovacao', 'modeloNegocio', 'equipe', 'impacto', 'viabilidade']
  const notas = Object.fromEntries(ids.map((id) =>
    [id, avaliacao.notasJson?.[id] ?? ({
      inovacao: avaliacao.notaInovacao,
      modeloNegocio: avaliacao.notaModeloNegocio,
      equipe: avaliacao.notaEquipe,
      impacto: avaliacao.notaImpacto,
      viabilidade: avaliacao.notaViabilidade,
    } as Record<string, number | null>)[id] ?? null],
  ))
  return {
    id: avaliacao.id,
    rubricaId: avaliacao.rubricaId,
    notas,
    pontuacaoTotal: avaliacao.notaTotal === null ? null : Number(avaliacao.notaTotal),
    parecer: avaliacao.parecerDescritivo,
    finalizada: !avaliacao.statusRascunho,
    avaliadoEm: avaliacao.avaliadoEm,
    atualizadoEm: avaliacao.atualizadoEm,
  }
}

function conferirNotasDaRubrica(
  rubrica: {
    criterios: Array<{ id: string; nome: string; notaMinima: number; notaMaxima: number }>
  },
  entrada: Record<string, unknown>,
  exigirTodas: boolean,
): { notas: Record<string, number>; erros: string[] } {
  const notas: Record<string, number> = {}
  const erros: string[] = []
  const ids = new Set(rubrica.criterios.map(({ id }) => id))
  for (const id of Object.keys(entrada)) {
    if (!ids.has(id)) erros.push(`Critério desconhecido: ${id.slice(0, 40)}.`)
  }
  for (const criterio of rubrica.criterios) {
    const valor = entrada[criterio.id]
    if (valor === undefined || valor === null) {
      if (exigirTodas) erros.push(`Informe a nota de "${criterio.nome}".`)
      continue
    }
    if (typeof valor !== 'number' || !Number.isInteger(valor)
      || valor < criterio.notaMinima || valor > criterio.notaMaxima) {
      erros.push(`"${criterio.nome}": a nota deve ser um número inteiro de ${criterio.notaMinima} a ${criterio.notaMaxima}.`)
      continue
    }
    notas[criterio.id] = valor
  }
  return { notas, erros }
}

export function pontuacaoTotalDaRubrica(
  rubrica: {
    pontuacaoMaxima: number
    criterios: Array<{ id: string; peso: number; notaMaxima: number }>
  },
  notas: Record<string, number>,
): number {
  const soma = rubrica.criterios.reduce(
    (total, criterio) => total
      + rubrica.pontuacaoMaxima * criterio.peso * (notas[criterio.id] / criterio.notaMaxima),
    0,
  )
  return Math.round(soma * 100) / 100
}
