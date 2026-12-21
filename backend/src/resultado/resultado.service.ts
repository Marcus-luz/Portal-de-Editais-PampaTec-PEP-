import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common'
import { DataSource, EntityManager, QueryFailedError } from 'typeorm'
import type { AuthUser } from '../auth/auth.types'
import { AvaliacaoService, type AvaliacaoFinalizada } from '../avaliacao/avaliacao.service'
import { RUBRICA, type CriterioId, type Notas } from '../avaliacao/rubrica'
import { aparar } from '../common/texto'
import { Avaliacao } from '../database/entities/avaliacao.entity'
import { Decisao } from '../database/entities/decisao.entity'
import { DesignacaoAvaliador } from '../database/entities/designacao-avaliador.entity'
import { PlanoDeNegocio } from '../database/entities/plano-de-negocio.entity'
import { ResultadoDaDecisao, StatusProposta } from '../database/enums'
import { FluxoService } from '../fluxo/fluxo.service'
import { MAX_AVALIACOES, MIN_AVALIACOES } from '../fluxo/transicoes'
import { consolidar, type Consolidado } from './consolidacao'
import type { RegistrarDecisaoDto } from './dto/registrar-decisao.dto'

export type SituacaoDaAvaliacao = 'NAO_INICIADA' | 'RASCUNHO' | 'FINALIZADA'

/** Um avaliador da banca e, se ele já finalizou, a avaliação dele. */
export interface AvaliacaoDaBanca {
  usuarioId: string
  nome: string
  situacao: SituacaoDaAvaliacao
  /** Notas, total e parecer só aparecem depois de finalizada. */
  notas: Notas | null
  pontuacaoTotal: number | null
  parecer: string | null
  avaliadoEm: Date | null
}

export interface DecisaoRegistrada {
  resultado: ResultadoDaDecisao
  justificativa: string | null
  pontuacaoTotal: number
  mediasPorCriterio: Record<string, number>
  atendeMinimos: boolean
  avaliacoesUtilizadas: string[]
  decididoPor: { id: string; nome: string } | null
  decididoEm: Date
}

export interface ConsolidacaoDaProposta {
  rubrica: Awaited<ReturnType<AvaliacaoService['obterRubrica']>>
  minimoDeAvaliacoes: number
  maximoDeAvaliacoes: number
  avaliadores: AvaliacaoDaBanca[]
  finalizadas: number
  pendentes: number
  /** Médias e conferência da RN06; nulo enquanto não há avaliação finalizada. */
  consolidado: Consolidado | null
  /** O gestor pode registrar a decisão agora. */
  podeDecidir: boolean
  /** Por que a decisão ainda não pode ser registrada. */
  impedimento: string | null
  decisao: DecisaoRegistrada | null
}

export type ResultadoPublicado = Pick<DecisaoRegistrada, 'resultado' | 'justificativa' | 'pontuacaoTotal'>

interface Banca {
  rubrica: ConsolidacaoDaProposta['rubrica']
  avaliadores: AvaliacaoDaBanca[]
  finalizadas: AvaliacaoFinalizada[]
  pendentes: number
  consolidado: Consolidado | null
}

function ehViolacaoDeUnicidade(erro: unknown): boolean {
  return (
    erro instanceof QueryFailedError &&
    (erro.driverError as { code?: string } | undefined)?.code === '23505'
  )
}

/**
 * Consolidação das avaliações da banca e registro da decisão (RF12, RF13).
 *
 * Só entram no cálculo as avaliações finalizadas. A decisão exige proposta
 * em avaliação, de 1 a 7 avaliações finalizadas e nenhum avaliador designado
 * com avaliação pendente. A proposta só pode ser selecionada se atingir os
 * mínimos da RN06; cada proposta é decidida por si, sem limite de
 * selecionadas (RN02).
 */
@Injectable()
export class ResultadoService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly avaliacoes: AvaliacaoService,
    private readonly fluxo: FluxoService,
  ) {}

  async consultar(planoId: string): Promise<ConsolidacaoDaProposta> {
    const manager = this.dataSource.manager
    const plano = await this.exigirProposta(manager, planoId)
    const banca = await this.banca(manager, planoId)
    const registrada = await manager.findOne(Decisao, {
      where: { planoDeNegocioId: planoId },
      relations: { decididoPor: true },
    })
    const impedimento = registrada ? 'A decisão desta proposta já foi registrada.' : impedimentoDe(plano, banca)
    return {
      rubrica: banca.rubrica,
      minimoDeAvaliacoes: MIN_AVALIACOES,
      maximoDeAvaliacoes: MAX_AVALIACOES,
      avaliadores: banca.avaliadores,
      finalizadas: banca.finalizadas.length,
      pendentes: banca.pendentes,
      consolidado: banca.consolidado,
      podeDecidir: impedimento === null,
      impedimento,
      decisao: registrada ? descrever(registrada) : null,
    }
  }

  async publicar(planoId: string, gestor: AuthUser): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      await this.exigirProposta(manager, planoId, true)
      if (!(await manager.exists(Decisao, { where: { planoDeNegocioId: planoId } }))) {
        throw new ConflictException('Registre a decisão antes de publicar o resultado.')
      }
      await this.fluxo.transicionar(
        { planoId, para: StatusProposta.RESULTADO_PUBLICADO, usuario: gestor },
        manager,
      )
    })
  }

  async resultadoPublicado(planoId: string, empreendedor: AuthUser): Promise<ResultadoPublicado> {
    const manager = this.dataSource.manager
    const plano = await manager.findOne(PlanoDeNegocio, {
      where: {
        id: planoId,
        status: StatusProposta.RESULTADO_PUBLICADO,
        empreendedor: { usuarioId: empreendedor.id },
      },
    })
    if (!plano) throw new NotFoundException('Resultado ainda não disponível.')
    const decisao = await manager.findOne(Decisao, { where: { planoDeNegocioId: plano.id } })
    if (!decisao) throw new NotFoundException('Resultado ainda não disponível.')
    return {
      resultado: decisao.resultado,
      justificativa: decisao.justificativa,
      pontuacaoTotal: Number(decisao.pontuacaoTotal),
    }
  }

  /**
   * Registra a decisão e leva a proposta a DECISAO_REGISTRADA, na mesma
   * transação. A pontuação é recalculada aqui; nada do cálculo vem do cliente.
   */
  async decidir(planoId: string, dto: RegistrarDecisaoDto, gestor: AuthUser): Promise<DecisaoRegistrada> {
    const justificativa = aparar(dto.justificativa ?? '') || null
    if (dto.decisao === ResultadoDaDecisao.NAO_SELECIONADA && !justificativa) {
      throw new BadRequestException('Informe a justificativa da não seleção.')
    }

    try {
      return await this.dataSource.transaction(async (manager) => {
        // O bloqueio da proposta impede que uma avaliação seja enviada ou um
        // avaliador seja designado entre o cálculo e o registro.
        const plano = await this.exigirProposta(manager, planoId, true)
        if (await manager.exists(Decisao, { where: { planoDeNegocioId: planoId } })) {
          throw new ConflictException('A decisão desta proposta já foi registrada.')
        }
        const banca = await this.banca(manager, planoId)
        const impedimento = impedimentoDe(plano, banca)
        if (impedimento || !banca.consolidado) {
          throw new ConflictException(impedimento ?? 'Não há avaliações para consolidar.')
        }
        const { consolidado } = banca
        if (dto.decisao === ResultadoDaDecisao.SELECIONADA && !consolidado.atendeMinimos) {
          throw new ConflictException(
            'A proposta não atingiu a pontuação mínima exigida pelo edital no total ou em algum critério e não pode ser selecionada.',
          )
        }

        const decisao = await manager.save(
          manager.create(Decisao, {
            planoDeNegocioId: planoId,
            resultado: dto.decisao,
            justificativa,
            rubricaId: banca.rubrica.id,
            mediasPorCriterio: Object.fromEntries(consolidado.criterios.map(({ id, media }) => [id, media])),
            pontuacaoTotal: consolidado.pontuacaoTotal.toFixed(2),
            atendeMinimos: consolidado.atendeMinimos,
            avaliacoesUtilizadas: banca.finalizadas.map((avaliacao) => avaliacao.id),
            decididoPorId: gestor.id,
          }),
        )
        // A justificativa fica só na decisão: o histórico de status é visível
        // ao empreendedor, e a decisão é sigilosa até a publicação.
        await this.fluxo.transicionar(
          { planoId, para: StatusProposta.DECISAO_REGISTRADA, usuario: gestor },
          manager,
        )
        return descrever({ ...decisao, decididoPor: undefined }, { id: gestor.id, nome: gestor.name })
      })
    } catch (erro) {
      // Dois registros simultâneos: o segundo esbarra na chave única.
      if (ehViolacaoDeUnicidade(erro)) {
        throw new ConflictException('A decisão desta proposta já foi registrada.')
      }
      throw erro
    }
  }

  private async rubricaDaProposta(
    planoId: string,
    manager: EntityManager,
  ) {
    if (typeof this.avaliacoes.obterRubrica === 'function') {
      return this.avaliacoes.obterRubrica(planoId, manager)
    }
    return {
      id: RUBRICA.id,
      nome: RUBRICA.nome,
      pontuacaoMaxima: RUBRICA.pontuacaoMaxima,
      criterios: RUBRICA.criterios.map((criterio) => ({ ...criterio })),
      atualizadoEm: new Date(),
    }
  }

  /** Rascunho não entrou no processo e responde como inexistente. */
  private async exigirProposta(manager: EntityManager, planoId: string, bloquear = false): Promise<PlanoDeNegocio> {
    const plano = await manager.findOne(PlanoDeNegocio, {
      where: { id: planoId },
      ...(bloquear ? { lock: { mode: 'pessimistic_write' as const } } : {}),
    })
    if (!plano || plano.status === StatusProposta.RASCUNHO) {
      throw new NotFoundException('Proposta não encontrada.')
    }
    return plano
  }

  /**
   * Avaliadores com designação ativa (e quem já finalizou), com a situação
   * de cada avaliação, e a consolidação das finalizadas.
   */
  private async banca(manager: EntityManager, planoId: string): Promise<Banca> {
    const rubrica = await this.rubricaDaProposta(planoId, manager)
    const designacoes = await manager.find(DesignacaoAvaliador, {
      where: { planoDeNegocioId: planoId },
      relations: { avaliador: { usuario: true } },
      order: { designadoEm: 'ASC' },
    })
    const finalizadas = await this.avaliacoes.finalizadasDaProposta(planoId, manager)
    const finalizadaDe = new Map(finalizadas.map((avaliacao) => [avaliacao.avaliadorId, avaliacao]))
    const rascunhos = await manager.find(Avaliacao, {
      where: { planoDeNegocioId: planoId, statusRascunho: true },
      select: { avaliadorId: true },
    })
    const comRascunho = new Set(rascunhos.map((rascunho) => rascunho.avaliadorId))

    const avaliadores = designacoes
      .filter((designacao) => !designacao.revogadoEm || finalizadaDe.has(designacao.avaliadorId))
      .map((designacao): AvaliacaoDaBanca => {
        const avaliacao = finalizadaDe.get(designacao.avaliadorId)
        return {
          usuarioId: designacao.avaliador?.usuarioId ?? '',
          nome: designacao.avaliador?.usuario?.nome ?? '',
          situacao: avaliacao ? 'FINALIZADA' : comRascunho.has(designacao.avaliadorId) ? 'RASCUNHO' : 'NAO_INICIADA',
          // O rascunho é do avaliador: o gestor só vê o que foi enviado.
          notas: avaliacao ? (avaliacao.notas as Notas) : null,
          pontuacaoTotal: avaliacao?.pontuacaoTotal ?? null,
          parecer: avaliacao?.parecer ?? null,
          avaliadoEm: avaliacao?.avaliadoEm ?? null,
        }
      })

    return {
      rubrica,
      avaliadores,
      finalizadas,
      pendentes: avaliadores.filter((avaliador) => avaliador.situacao !== 'FINALIZADA').length,
      consolidado: finalizadas.length > 0
        ? consolidar(finalizadas.map((avaliacao) => avaliacao.notas as Record<string, number>), rubrica)
        : null,
    }
  }
}

/** Motivo que impede registrar a decisão agora, ou nulo se nada impede. */
function impedimentoDe(plano: PlanoDeNegocio, banca: Banca): string | null {
  if (plano.status !== StatusProposta.EM_AVALIACAO) return 'A proposta não está em avaliação.'
  const finalizadas = banca.finalizadas.length
  if (finalizadas < MIN_AVALIACOES || finalizadas > MAX_AVALIACOES) {
    return `A decisão exige de ${MIN_AVALIACOES} a ${MAX_AVALIACOES} avaliações finalizadas; a proposta tem ${finalizadas}.`
  }
  if (banca.pendentes > 0) {
    return banca.pendentes === 1
      ? 'Há 1 avaliador designado que ainda não enviou a avaliação. Aguarde o envio ou remova a designação.'
      : `Há ${banca.pendentes} avaliadores designados que ainda não enviaram a avaliação. Aguarde os envios ou remova as designações.`
  }
  return null
}

function descrever(decisao: Decisao, autor?: { id: string; nome: string }): DecisaoRegistrada {
  const decididoPor = autor ?? (decisao.decididoPor ? { id: decisao.decididoPor.id, nome: decisao.decididoPor.nome } : null)
  return {
    resultado: decisao.resultado,
    justificativa: decisao.justificativa,
    pontuacaoTotal: Number(decisao.pontuacaoTotal),
    mediasPorCriterio: decisao.mediasPorCriterio as Record<CriterioId, number>,
    atendeMinimos: decisao.atendeMinimos,
    avaliacoesUtilizadas: decisao.avaliacoesUtilizadas,
    decididoPor,
    decididoEm: decisao.decididoEm,
  }
}
