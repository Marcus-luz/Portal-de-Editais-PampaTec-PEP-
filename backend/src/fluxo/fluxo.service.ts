import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common'
import { DataSource, EntityManager } from 'typeorm'
import type { AuthUser } from '../auth/auth.types'
import { Avaliacao } from '../database/entities/avaliacao.entity'
import { Empreendedor } from '../database/entities/empreendedor.entity'
import { HistoricoStatus } from '../database/entities/historico-status.entity'
import { PlanoDeNegocio } from '../database/entities/plano-de-negocio.entity'
import { StatusProposta, TipoUsuario } from '../database/enums'
import { etapaDoStatus, etapasDaProposta, type Etapa } from './etapas'
import {
  EXIGEM_JUSTIFICATIVA,
  MAX_AVALIACOES,
  MIN_AVALIACOES,
  buscarTransicao,
  ehDecisaoFinal,
} from './transicoes'

export interface PedidoDeTransicao {
  planoId: string
  para: StatusProposta
  usuario: AuthUser
  justificativa?: string
}

export interface ResultadoDaTransicao {
  id: string
  statusAnterior: StatusProposta
  status: StatusProposta
}

export interface EventoDoHistorico {
  statusAnterior: StatusProposta | null
  statusNovo: StatusProposta
  justificativa: string | null
  alteradoEm: Date
  /** Só o nome: o identificador interno de quem movimentou não sai da API. */
  alteradoPor: { nome: string } | null
}

export interface SituacaoDaProposta {
  id: string
  titulo: string
  status: StatusProposta
  etapa: Etapa
  etapas: ReturnType<typeof etapasDaProposta>
  /** Motivo informado na última movimentação (pedido de ajuste, reprovação). */
  justificativa: string | null
  /** Data da última movimentação; para rascunho, da última alteração. */
  atualizadoEm: Date
}

/**
 * Único ponto que altera `plano_de_negocio.status` e grava em
 * `historico_status` (RF07, RNF-RAS-02). As duas operações acontecem na
 * mesma transação.
 */
@Injectable()
export class FluxoService {
  constructor(private readonly dataSource: DataSource) {}

  /**
   * Muda o status da proposta e registra o histórico.
   * Outros serviços (submissão, triagem, decisão) passam o `manager` da sua
   * própria transação para que tudo seja confirmado junto.
   */
  transicionar(
    pedido: PedidoDeTransicao,
    manager?: EntityManager,
  ): Promise<ResultadoDaTransicao> {
    return manager
      ? this.aplicar(manager, pedido)
      : this.dataSource.transaction((m) => this.aplicar(m, pedido))
  }

  /**
   * Proposta que o usuário pode consultar (o dono, ou o gestor depois do
   * envio); as demais respondem como inexistentes. Para os módulos que
   * mostram dados ligados à proposta.
   */
  async exigirConsulta(planoId: string, usuario: AuthUser): Promise<PlanoDeNegocio> {
    const manager = this.dataSource.manager
    const encontrado = await manager.findOne(PlanoDeNegocio, { where: { id: planoId } })
    return this.exigirAcesso(manager, encontrado, usuario)
  }

  /** Linha do tempo da proposta, da mais antiga para a mais recente. */
  async historico(planoId: string, usuario: AuthUser): Promise<EventoDoHistorico[]> {
    const manager = this.dataSource.manager
    const encontrado = await manager.findOne(PlanoDeNegocio, { where: { id: planoId } })
    await this.exigirAcesso(manager, encontrado, usuario)

    const eventos = await manager.find(HistoricoStatus, {
      where: { planoDeNegocioId: planoId },
      relations: { alteradoPor: true },
      order: { alteradoEm: 'ASC' },
    })
    return eventos.map((evento) => ({
      statusAnterior: evento.statusAnterior,
      statusNovo: evento.statusNovo,
      justificativa: evento.justificativa,
      alteradoEm: evento.alteradoEm,
      alteradoPor: evento.alteradoPor ? { nome: evento.alteradoPor.nome } : null,
    }))
  }

  /**
   * Etapa e status atuais da proposta (RF03), com a data e a justificativa
   * da última movimentação registrada no histórico.
   */
  async situacao(planoId: string, usuario: AuthUser): Promise<SituacaoDaProposta> {
    const manager = this.dataSource.manager
    const encontrado = await manager.findOne(PlanoDeNegocio, { where: { id: planoId } })
    const plano = await this.exigirAcesso(manager, encontrado, usuario)

    const ultima = await manager.findOne(HistoricoStatus, {
      where: { planoDeNegocioId: planoId },
      order: { alteradoEm: 'DESC' },
    })
    return {
      id: plano.id,
      titulo: plano.titulo,
      status: plano.status,
      etapa: etapaDoStatus(plano.status),
      etapas: etapasDaProposta(plano.status),
      // O histórico só é gravado junto com o status; se divergirem, o texto
      // da última movimentação não se aplica ao status atual.
      justificativa: ultima?.statusNovo === plano.status ? ultima.justificativa : null,
      atualizadoEm: ultima?.alteradoEm ?? plano.atualizadoEm,
    }
  }

  private async aplicar(
    manager: EntityManager,
    { planoId, para, usuario, justificativa }: PedidoDeTransicao,
  ): Promise<ResultadoDaTransicao> {
    // O bloqueio da linha impede duas transições simultâneas da mesma proposta.
    const encontrado = await manager.findOne(PlanoDeNegocio, {
      where: { id: planoId },
      lock: { mode: 'pessimistic_write' },
    })
    const plano = await this.exigirAcesso(manager, encontrado, usuario)

    const de = plano.status
    const transicao = buscarTransicao(de, para)
    if (!transicao) {
      throw new ConflictException(`Transição de ${de} para ${para} não é permitida.`)
    }
    if (!transicao.papeis.includes(usuario.role)) {
      throw new ForbiddenException('Seu perfil não pode realizar esta transição.')
    }

    const motivo = justificativa?.trim() || null
    if (EXIGEM_JUSTIFICATIVA.includes(para) && !motivo) {
      throw new BadRequestException('Informe a justificativa.')
    }

    if (ehDecisaoFinal(transicao)) {
      const finalizadas = await manager.count(Avaliacao, {
        where: { planoDeNegocioId: planoId, statusRascunho: false },
      })
      if (finalizadas < MIN_AVALIACOES || finalizadas > MAX_AVALIACOES) {
        throw new ConflictException(
          `O registro da decisão exige de ${MIN_AVALIACOES} a ${MAX_AVALIACOES} avaliações finalizadas; a proposta tem ${finalizadas}.`,
        )
      }
    }

    await manager.update(PlanoDeNegocio, { id: planoId }, { status: para })
    await manager.insert(HistoricoStatus, {
      planoDeNegocioId: planoId,
      // Rascunho não entra no histórico: a submissão é o primeiro evento.
      statusAnterior: de === StatusProposta.RASCUNHO ? null : de,
      statusNovo: para,
      alteradoPorId: usuario.id,
      justificativa: motivo,
    })

    return { id: planoId, statusAnterior: de, status: para }
  }

  /**
   * Gestor acessa qualquer proposta já enviada; empreendedor, só as suas. Para não
   * revelar a existência de propostas alheias, a resposta é a mesma de
   * proposta inexistente.
   */
  private async exigirAcesso(
    manager: EntityManager,
    plano: PlanoDeNegocio | null,
    usuario: AuthUser,
  ): Promise<PlanoDeNegocio> {
    const naoEncontrada = new NotFoundException('Proposta não encontrada.')
    if (!plano) throw naoEncontrada
    if (usuario.role === TipoUsuario.GESTOR) {
      // Rascunho ainda não entrou no processo: o gestor não o enxerga.
      if (plano.status === StatusProposta.RASCUNHO) throw naoEncontrada
      return plano
    }
    if (usuario.role !== TipoUsuario.EMPREENDEDOR) throw naoEncontrada

    const dono = await manager.findOne(Empreendedor, {
      where: { id: plano.empreendedorId },
    })
    if (dono?.usuarioId !== usuario.id) throw naoEncontrada
    return plano
  }
}
