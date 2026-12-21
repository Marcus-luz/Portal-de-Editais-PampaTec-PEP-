import { ForbiddenException, Injectable } from '@nestjs/common'
import { DataSource, EntityManager, IsNull } from 'typeorm'
import type { AuthUser } from '../auth/auth.types'
import { Avaliacao } from '../database/entities/avaliacao.entity'
import { Avaliador } from '../database/entities/avaliador.entity'
import { DesignacaoAvaliador } from '../database/entities/designacao-avaliador.entity'
import { StatusProposta, TipoUsuario } from '../database/enums'
import { etapaDoStatus, ETAPAS, type Etapa } from '../fluxo/etapas'
import type { SituacaoDaAvaliacao } from './designacao.service'

/** Proposta atribuída ao avaliador, como aparece na área de trabalho dele. */
export interface PropostaAtribuida {
  id: string
  titulo: string
  edital: { id: string; numeroEdital: string; titulo: string } | null
  etapa: { id: Etapa; rotulo: string }
  status: StatusProposta
  designadoEm: Date
  /** Situação da avaliação do próprio avaliador. */
  avaliacao: SituacaoDaAvaliacao
}

/**
 * Autorização do avaliador (RF09, RNF-PROT-04): ele só acessa a proposta para
 * a qual tem designação ativa. A verificação considera a identidade da
 * sessão, o perfil e o vínculo, e é feita a cada requisição: uma designação
 * removida deixa de dar acesso na hora.
 *
 * Usado pela consulta da proposta e dos documentos, e disponível para as
 * operações de avaliação.
 */
@Injectable()
export class AcessoDoAvaliadorService {
  constructor(private readonly dataSource: DataSource) {}

  /**
   * Designação ativa do usuário para a proposta. Sem ela, responde 403 com a
   * mesma mensagem para proposta inexistente e para proposta de outro
   * avaliador, para não revelar quais propostas existem.
   */
  async exigirDesignacao(
    planoId: string,
    usuario: AuthUser,
    manager: EntityManager = this.dataSource.manager,
  ): Promise<DesignacaoAvaliador> {
    const negado = new ForbiddenException('Você não tem designação válida para esta proposta.')
    if (usuario.role !== TipoUsuario.AVALIADOR) throw negado

    const avaliador = await manager.findOne(Avaliador, { where: { usuarioId: usuario.id } })
    if (!avaliador) throw negado
    const designacao = await manager.findOne(DesignacaoAvaliador, {
      where: { planoDeNegocioId: planoId, avaliadorId: avaliador.id, revogadoEm: IsNull() },
    })
    if (!designacao) throw negado
    return designacao
  }

  /** Propostas com designação ativa do avaliador, da mais recente para a mais antiga. */
  async propostasAtribuidas(usuario: AuthUser): Promise<PropostaAtribuida[]> {
    const manager = this.dataSource.manager
    const avaliador = await manager.findOne(Avaliador, { where: { usuarioId: usuario.id } })
    if (!avaliador) return []

    const designacoes = await manager.find(DesignacaoAvaliador, {
      where: { avaliadorId: avaliador.id, revogadoEm: IsNull() },
      relations: { planoDeNegocio: { edital: true } },
      order: { designadoEm: 'DESC' },
    })
    const avaliacoes = await manager.find(Avaliacao, { where: { avaliadorId: avaliador.id } })
    const situacao = new Map<string, SituacaoDaAvaliacao>(
      avaliacoes.map((avaliacao) => [
        avaliacao.planoDeNegocioId,
        avaliacao.statusRascunho ? 'RASCUNHO' : 'FINALIZADA',
      ]),
    )
    const rotuloDaEtapa = new Map(ETAPAS.map((etapa) => [etapa.id, etapa.rotulo]))

    return designacoes.flatMap((designacao) => {
      const plano = designacao.planoDeNegocio
      if (!plano) return []
      const etapa = etapaDoStatus(plano.status)
      const edital = plano.edital
      return [
        {
          id: plano.id,
          titulo: plano.titulo,
          edital: edital
            ? { id: edital.id, numeroEdital: edital.numeroEdital, titulo: edital.titulo }
            : null,
          etapa: { id: etapa, rotulo: rotuloDaEtapa.get(etapa) ?? etapa },
          status: plano.status,
          designadoEm: designacao.designadoEm,
          avaliacao: situacao.get(plano.id) ?? 'NAO_INICIADA',
        },
      ]
    })
  }
}
