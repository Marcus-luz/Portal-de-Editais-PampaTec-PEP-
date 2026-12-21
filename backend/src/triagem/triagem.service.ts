import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common'
import { DataSource, EntityManager, In, IsNull } from 'typeorm'
import type { AuthUser } from '../auth/auth.types'
import { aparar } from '../common/texto'
import { Documento } from '../database/entities/documento.entity'
import { Manifestacao } from '../database/entities/manifestacao.entity'
import { Pendencia } from '../database/entities/pendencia.entity'
import { PlanoDeNegocio } from '../database/entities/plano-de-negocio.entity'
import { Triagem } from '../database/entities/triagem.entity'
import { DecisaoTriagem, StatusProposta, TipoDocumento } from '../database/enums'
import { FluxoService, type ResultadoDaTransicao } from '../fluxo/fluxo.service'
import { DOCUMENTOS_OBRIGATORIOS, ROTULO_DO_DOCUMENTO } from '../proposta/documentos'
import { FORMULARIO } from '../proposta/formulario'
import type { RegistrarTriagemDto } from './dto/registrar-triagem.dto'

/** Status em que a proposta fica depois de cada decisão da triagem. */
const STATUS_DA_DECISAO: Record<DecisaoTriagem, StatusProposta> = {
  [DecisaoTriagem.APROVADA]: StatusProposta.EM_AVALIACAO,
  [DecisaoTriagem.AJUSTE_SOLICITADO]: StatusProposta.PENDENTE_CORRECAO,
  [DecisaoTriagem.REPROVADA]: StatusProposta.REPROVADO_TRIAGEM,
}

/** Limites de uma solicitação de correção. */
export const MAX_PENDENCIAS = 30
const MAX_DESCRICAO = 1000

/** Campos do formulário que podem receber pendência, com o nome mostrado. */
const CAMPOS = new Map(
  FORMULARIO.flatMap((secao) =>
    secao.campos.map((campo) => [campo.id, `${campo.rotulo} (${secao.titulo})`] as const),
  ),
)

/** Item a corrigir: um campo do formulário ou um tipo de documento. */
export interface PendenciaRegistrada {
  id: string
  campo: string | null
  tipoDocumento: TipoDocumento | null
  /** Nome do campo ou do documento, para mostrar na tela. */
  item: string
  descricao: string
  criadaEm: Date
  /** Nulo até o gestor conferir a correção, na triagem seguinte. */
  resolvidaEm: Date | null
}

export interface TriagemRegistrada {
  id: string
  decisao: DecisaoTriagem
  elegivelBaseTecnologica: boolean
  justificativa: string | null
  realizadaEm: Date
  gestor: { id: string; nome: string } | null
  pendencias: PendenciaRegistrada[]
}

/** Linha do checklist documental da triagem. */
export interface ExigenciaDocumental {
  tipoDocumento: TipoDocumento
  rotulo: string
  obrigatorio: boolean
  /** Há arquivo enviado para este tipo de documento. */
  atendida: boolean
  documento: { id: string; nomeArquivo: string; versao: number; enviadoEm: Date } | null
  /** Há pendência em aberto apontada para este documento. */
  comPendencia: boolean
}

export interface TriagensDaProposta {
  /** Base tecnológica declarada na manifestação, para a conferência da RN01. */
  baseTecnologica: string | null
  /** Exigências documentais do edital e o que foi enviado para cada uma. */
  exigencias: ExigenciaDocumental[]
  /** Triagens já registradas, da mais antiga para a mais recente. */
  triagens: TriagemRegistrada[]
}

interface PendenciaConferida {
  campo: string | null
  tipoDocumento: TipoDocumento | null
  descricao: string
}

/**
 * Triagem documental e de elegibilidade (RF06). As mudanças de status passam
 * pelo FluxoService, que confere a transição e grava o histórico; este
 * serviço guarda a decisão formal do gestor e as pendências apontadas.
 */
@Injectable()
export class TriagemService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly fluxoService: FluxoService,
  ) {}

  /** O gestor assume a conferência: SUBMETIDO passa a EM_TRIAGEM. */
  iniciar(planoId: string, gestor: AuthUser): Promise<ResultadoDaTransicao> {
    return this.fluxoService.transicionar({
      planoId,
      para: StatusProposta.EM_TRIAGEM,
      usuario: gestor,
    })
  }

  /**
   * Registra a decisão da triagem e move a proposta, na mesma transação:
   * aprovar libera para avaliação, solicitar correção devolve ao
   * empreendedor (com a lista do que corrigir) e reprovar encerra o processo.
   */
  async registrar(
    planoId: string,
    dto: RegistrarTriagemDto,
    gestor: AuthUser,
  ): Promise<TriagemRegistrada> {
    const justificativa = aparar(dto.justificativa ?? '') || null
    if (dto.decisao !== DecisaoTriagem.APROVADA && !justificativa) {
      throw new BadRequestException(
        'Informe a justificativa: ela é obrigatória para reprovar ou solicitar correção.',
      )
    }
    if (dto.decisao === DecisaoTriagem.APROVADA && !dto.elegivelBaseTecnologica) {
      throw new BadRequestException(
        'Uma proposta que não é de base tecnológica não pode ser aprovada na triagem (RN01).',
      )
    }
    const pendencias = this.conferirPendencias(dto)

    return this.dataSource.transaction(async (manager) => {
      // A decisão só vale para proposta em triagem. A conferência é feita
      // aqui, sem depender da matriz do fluxo: uma tela desatualizada não
      // pode decidir sobre uma proposta que já saiu da triagem.
      const plano = await manager.findOne(PlanoDeNegocio, {
        where: { id: planoId },
        lock: { mode: 'pessimistic_write' },
      })
      if (!plano || plano.status === StatusProposta.RASCUNHO) {
        throw new NotFoundException('Proposta não encontrada.')
      }
      if (plano.status !== StatusProposta.EM_TRIAGEM) {
        throw new ConflictException(
          'A proposta não está em triagem. Atualize a página para ver a situação atual.',
        )
      }

      await this.fluxoService.transicionar(
        { planoId, para: STATUS_DA_DECISAO[dto.decisao], usuario: gestor, justificativa: justificativa ?? undefined },
        manager,
      )
      // Nova decisão depois de um reenvio: o gestor conferiu a correção, e as
      // pendências das triagens anteriores deixam de estar em aberto. O que
      // continuar errado entra como pendência desta triagem.
      await this.fecharPendencias(manager, planoId)
      const triagem = await manager.save(
        manager.create(Triagem, {
          planoDeNegocioId: planoId,
          gestorId: gestor.id,
          decisao: dto.decisao,
          elegivelBaseTecnologica: dto.elegivelBaseTecnologica,
          justificativa,
        }),
      )
      const gravadas: Pendencia[] = []
      for (const pendencia of pendencias) {
        gravadas.push(
          await manager.save(
            manager.create(Pendencia, { triagemId: triagem.id, ...pendencia, resolvidaEm: null }),
          ),
        )
      }
      return {
        id: triagem.id,
        decisao: triagem.decisao,
        elegivelBaseTecnologica: triagem.elegivelBaseTecnologica,
        justificativa: triagem.justificativa,
        realizadaEm: triagem.realizadaEm,
        gestor: { id: gestor.id, nome: gestor.name },
        pendencias: gravadas.map(descreverPendencia),
      }
    })
  }

  /** Dados para a tela de triagem; rascunho não entrou no processo. */
  async consultar(planoId: string): Promise<TriagensDaProposta> {
    const manager = this.dataSource.manager
    const plano = await manager.findOne(PlanoDeNegocio, { where: { id: planoId } })
    if (!plano || plano.status === StatusProposta.RASCUNHO) {
      throw new NotFoundException('Proposta não encontrada.')
    }
    const manifestacao = await manager.findOne(Manifestacao, {
      where: { id: plano.manifestacaoId },
    })
    const triagens = await manager.find(Triagem, {
      where: { planoDeNegocioId: planoId },
      relations: { gestor: true },
      order: { realizadaEm: 'ASC' },
    })
    const pendencias = await this.pendenciasDasTriagens(manager, triagens.map((t) => t.id))
    return {
      baseTecnologica: manifestacao?.baseTecnologica ?? null,
      exigencias: await this.exigencias(manager, planoId, pendencias),
      triagens: triagens.map((triagem) => ({
        id: triagem.id,
        decisao: triagem.decisao,
        elegivelBaseTecnologica: triagem.elegivelBaseTecnologica,
        justificativa: triagem.justificativa,
        realizadaEm: triagem.realizadaEm,
        gestor: triagem.gestor ? { id: triagem.gestor.id, nome: triagem.gestor.nome } : null,
        pendencias: pendencias
          .filter((pendencia) => pendencia.triagemId === triagem.id)
          .map(descreverPendencia),
      })),
    }
  }

  /**
   * Pendências da proposta para quem pode vê-la (o dono ou o gestor), das
   * mais recentes para as mais antigas. É o que o empreendedor consulta para
   * saber o que corrigir (RF04); não inclui a elegibilidade nem quem triou.
   * O reenvio não fecha a pendência: isso acontece na triagem seguinte.
   */
  async pendencias(planoId: string, usuario: AuthUser): Promise<PendenciaRegistrada[]> {
    const manager = this.dataSource.manager
    await this.fluxoService.exigirConsulta(planoId, usuario)
    const triagens = await manager.find(Triagem, { where: { planoDeNegocioId: planoId } })
    const pendencias = await this.pendenciasDasTriagens(manager, triagens.map((t) => t.id))
    return pendencias.reverse().map(descreverPendencia)
  }

  /** Marca como conferidas as pendências em aberto das triagens da proposta. */
  private async fecharPendencias(manager: EntityManager, planoId: string): Promise<void> {
    const triagens = await manager.find(Triagem, { where: { planoDeNegocioId: planoId } })
    if (triagens.length === 0) return
    await manager.update(
      Pendencia,
      { triagemId: In(triagens.map((t) => t.id)), resolvidaEm: IsNull() },
      { resolvidaEm: new Date() },
    )
  }

  /**
   * Confere as pendências recebidas. Elas só existem na solicitação de
   * correção, que exige ao menos uma; cada uma aponta um campo do formulário
   * ou um tipo de documento e diz o que corrigir.
   */
  private conferirPendencias(dto: RegistrarTriagemDto): PendenciaConferida[] {
    const recebidas = dto.pendencias ?? []
    if (dto.decisao !== DecisaoTriagem.AJUSTE_SOLICITADO) {
      if (recebidas.length > 0) {
        throw new BadRequestException('Pendências só podem ser registradas ao solicitar correção.')
      }
      return []
    }
    if (recebidas.length === 0) {
      throw new BadRequestException(
        'Informe ao menos uma pendência: o que o empreendedor precisa corrigir.',
      )
    }
    if (recebidas.length > MAX_PENDENCIAS) {
      throw new BadRequestException(`Registre no máximo ${MAX_PENDENCIAS} pendências.`)
    }

    const tipos: readonly string[] = Object.values(TipoDocumento)
    return recebidas.map((item, indice) => {
      const invalida = (motivo: string) =>
        new BadRequestException(`Pendência ${indice + 1}: ${motivo}`)
      if (item === null || typeof item !== 'object' || Array.isArray(item)) throw invalida('formato inválido.')

      const { campo, tipoDocumento, descricao, ...resto } = item as Record<string, unknown>
      if (Object.keys(resto).length > 0) throw invalida('informe só campo ou tipoDocumento, e a descrição.')
      const temCampo = campo !== undefined && campo !== null
      const temDocumento = tipoDocumento !== undefined && tipoDocumento !== null
      if (temCampo === temDocumento) throw invalida('aponte um campo do formulário ou um documento.')
      if (temCampo && (typeof campo !== 'string' || !CAMPOS.has(campo))) throw invalida('campo desconhecido.')
      if (temDocumento && (typeof tipoDocumento !== 'string' || !tipos.includes(tipoDocumento))) {
        throw invalida('tipo de documento desconhecido.')
      }
      const texto = typeof descricao === 'string' ? aparar(descricao) : ''
      if (!texto) throw invalida('descreva o que precisa ser corrigido.')
      if (texto.length > MAX_DESCRICAO) throw invalida(`use no máximo ${MAX_DESCRICAO} caracteres na descrição.`)

      return {
        campo: temCampo ? (campo as string) : null,
        tipoDocumento: temDocumento ? (tipoDocumento as TipoDocumento) : null,
        descricao: texto,
      }
    })
  }

  private async pendenciasDasTriagens(manager: EntityManager, triagemIds: string[]): Promise<Pendencia[]> {
    if (triagemIds.length === 0) return []
    return manager.find(Pendencia, {
      where: { triagemId: In(triagemIds) },
      order: { criadaEm: 'ASC' },
    })
  }

  /** Checklist: cada tipo de documento, o arquivo atual e pendência aberta. */
  private async exigencias(
    manager: EntityManager,
    planoId: string,
    pendencias: Pendencia[],
  ): Promise<ExigenciaDocumental[]> {
    const documentos = await manager.find(Documento, {
      where: { planoDeNegocioId: planoId },
      order: { versao: 'DESC' },
    })
    const comPendencia = new Set(
      pendencias.filter((p) => !p.resolvidaEm && p.tipoDocumento).map((p) => p.tipoDocumento),
    )
    return Object.values(TipoDocumento)
      .map((tipo) => {
        const atual = documentos.find((documento) => documento.tipoDocumento === tipo)
        return {
          tipoDocumento: tipo,
          rotulo: ROTULO_DO_DOCUMENTO[tipo],
          obrigatorio: DOCUMENTOS_OBRIGATORIOS.includes(tipo),
          atendida: Boolean(atual),
          documento: atual
            ? { id: atual.id, nomeArquivo: atual.nomeArquivo, versao: atual.versao, enviadoEm: atual.enviadoEm }
            : null,
          comPendencia: comPendencia.has(tipo),
        }
      })
      // Documento opcional que não foi enviado não é exigência.
      .filter((exigencia) => exigencia.obrigatorio || exigencia.atendida)
  }
}

function descreverPendencia(pendencia: Pendencia): PendenciaRegistrada {
  const item = pendencia.campo
    ? (CAMPOS.get(pendencia.campo) ?? pendencia.campo)
    : pendencia.tipoDocumento
      ? ROTULO_DO_DOCUMENTO[pendencia.tipoDocumento]
      : ''
  return {
    id: pendencia.id,
    campo: pendencia.campo,
    tipoDocumento: pendencia.tipoDocumento,
    item,
    descricao: pendencia.descricao,
    criadaEm: pendencia.criadaEm,
    resolvidaEm: pendencia.resolvidaEm,
  }
}
