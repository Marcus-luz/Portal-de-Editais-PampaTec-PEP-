import { ConflictException, Injectable, NotFoundException } from '@nestjs/common'
import { DataSource, EntityManager, IsNull, QueryFailedError } from 'typeorm'
import type { AuthUser } from '../auth/auth.types'
import { Avaliacao } from '../database/entities/avaliacao.entity'
import { Avaliador } from '../database/entities/avaliador.entity'
import { DesignacaoAvaliador } from '../database/entities/designacao-avaliador.entity'
import { PlanoDeNegocio } from '../database/entities/plano-de-negocio.entity'
import { Usuario } from '../database/entities/usuario.entity'
import { StatusProposta, TipoUsuario } from '../database/enums'
import { MAX_AVALIACOES, MIN_AVALIACOES } from '../fluxo/transicoes'

export interface AvaliadorDisponivel {
  usuarioId: string
  nome: string
  email: string
  instituicao: string | null
  areaExpertise: string | null
}

/** Situação da avaliação do avaliador designado para a proposta. */
export type SituacaoDaAvaliacao = 'NAO_INICIADA' | 'RASCUNHO' | 'FINALIZADA'

export interface AvaliadorDesignado {
  usuarioId: string
  nome: string
  email: string
  designadoEm: Date
  designadoPor: string | null
  avaliacao: SituacaoDaAvaliacao
}

export interface DesignacoesDaProposta {
  /** O gestor pode designar e remover agora (proposta em avaliação). */
  editavel: boolean
  minimo: number
  maximo: number
  avaliadores: AvaliadorDesignado[]
}

function ehViolacaoDeUnicidade(erro: unknown): boolean {
  return (
    erro instanceof QueryFailedError &&
    (erro.driverError as { code?: string } | undefined)?.code === '23505'
  )
}

/**
 * Designação de avaliadores às propostas que passaram pela triagem (RF08).
 * A designação ativa é o que dará ao avaliador acesso à proposta (RF09).
 * Remover não apaga a linha: marca `revogado_em`, e designar de novo a reativa.
 */
@Injectable()
export class DesignacaoService {
  constructor(private readonly dataSource: DataSource) {}

  /** Usuários ativos com perfil de avaliador, em ordem alfabética. */
  async listarAvaliadores(): Promise<AvaliadorDisponivel[]> {
    const manager = this.dataSource.manager
    const usuarios = await manager.find(Usuario, {
      where: { tipoUsuario: TipoUsuario.AVALIADOR, ativo: true },
      order: { nome: 'ASC' },
    })
    const cadastros = await manager.find(Avaliador)
    const porUsuario = new Map(cadastros.map((cadastro) => [cadastro.usuarioId, cadastro]))
    return usuarios.map((usuario) => ({
      usuarioId: usuario.id,
      nome: usuario.nome,
      email: usuario.email,
      instituicao: porUsuario.get(usuario.id)?.instituicao ?? null,
      areaExpertise: porUsuario.get(usuario.id)?.areaExpertise ?? null,
    }))
  }

  async listarDaProposta(planoId: string): Promise<DesignacoesDaProposta> {
    const manager = this.dataSource.manager
    const plano = await this.exigirProposta(manager, planoId)
    return this.descrever(manager, plano)
  }

  /** Designa o avaliador; a proposta precisa estar em avaliação. */
  async designar(planoId: string, usuarioId: string, gestor: AuthUser): Promise<DesignacoesDaProposta> {
    try {
      return await this.dataSource.transaction(async (manager) => {
        // O bloqueio da proposta serializa as designações simultâneas.
        const plano = await this.exigirEdicao(manager, planoId)
        const avaliador = await this.cadastroDoAvaliador(manager, usuarioId)

        const existente = await manager.findOne(DesignacaoAvaliador, {
          where: { planoDeNegocioId: planoId, avaliadorId: avaliador.id },
        })
        if (existente && !existente.revogadoEm) {
          throw new ConflictException('Este avaliador já está designado para a proposta.')
        }
        const ativas = await manager.count(DesignacaoAvaliador, {
          where: { planoDeNegocioId: planoId, revogadoEm: IsNull() },
        })
        if (ativas >= MAX_AVALIACOES) {
          throw new ConflictException(
            `A proposta já tem ${MAX_AVALIACOES} avaliadores, que é o máximo permitido.`,
          )
        }

        if (existente) {
          // Avaliador removido antes: a mesma linha volta a valer.
          await manager.update(
            DesignacaoAvaliador,
            { id: existente.id },
            { revogadoEm: null, designadoPorId: gestor.id, designadoEm: new Date() },
          )
        } else {
          await manager.save(
            manager.create(DesignacaoAvaliador, {
              planoDeNegocioId: planoId,
              avaliadorId: avaliador.id,
              designadoPorId: gestor.id,
              revogadoEm: null,
            }),
          )
        }
        return this.descrever(manager, plano)
      })
    } catch (erro) {
      if (ehViolacaoDeUnicidade(erro)) {
        throw new ConflictException('Este avaliador já está designado para a proposta.')
      }
      throw erro
    }
  }

  /** Remove a designação; quem já enviou a avaliação não pode ser removido. */
  remover(planoId: string, usuarioId: string): Promise<DesignacoesDaProposta> {
    return this.dataSource.transaction(async (manager) => {
      const plano = await this.exigirEdicao(manager, planoId)
      const avaliador = await manager.findOne(Avaliador, { where: { usuarioId } })
      const designacao = avaliador
        ? await manager.findOne(DesignacaoAvaliador, {
            where: { planoDeNegocioId: planoId, avaliadorId: avaliador.id, revogadoEm: IsNull() },
          })
        : null
      if (!avaliador || !designacao) {
        throw new NotFoundException('Este avaliador não está designado para a proposta.')
      }
      const avaliacao = await manager.findOne(Avaliacao, {
        where: { planoDeNegocioId: planoId, avaliadorId: avaliador.id },
      })
      if (avaliacao && !avaliacao.statusRascunho) {
        throw new ConflictException(
          'Este avaliador já enviou a avaliação da proposta e não pode ser removido.',
        )
      }
      await manager.update(DesignacaoAvaliador, { id: designacao.id }, { revogadoEm: new Date() })
      return this.descrever(manager, plano)
    })
  }

  /** Rascunho não entrou no processo e responde como inexistente. */
  private async exigirProposta(
    manager: EntityManager,
    planoId: string,
    bloquear = false,
  ): Promise<PlanoDeNegocio> {
    const plano = await manager.findOne(PlanoDeNegocio, {
      where: { id: planoId },
      ...(bloquear ? { lock: { mode: 'pessimistic_write' as const } } : {}),
    })
    if (!plano || plano.status === StatusProposta.RASCUNHO) {
      throw new NotFoundException('Proposta não encontrada.')
    }
    return plano
  }

  private async exigirEdicao(manager: EntityManager, planoId: string): Promise<PlanoDeNegocio> {
    const plano = await this.exigirProposta(manager, planoId, true)
    if (plano.status !== StatusProposta.EM_AVALIACAO) {
      throw new ConflictException(
        'Só é possível designar ou remover avaliadores de propostas em avaliação.',
      )
    }
    return plano
  }

  /** Cadastro de avaliador do usuário; criado na primeira designação. */
  private async cadastroDoAvaliador(manager: EntityManager, usuarioId: string): Promise<Avaliador> {
    const usuario = await manager.findOne(Usuario, { where: { id: usuarioId } })
    if (!usuario || usuario.tipoUsuario !== TipoUsuario.AVALIADOR || !usuario.ativo) {
      throw new NotFoundException('Avaliador não encontrado.')
    }
    const cadastro = await manager.findOne(Avaliador, { where: { usuarioId } })
    if (cadastro) return cadastro
    return manager.save(
      manager.create(Avaliador, { usuarioId, instituicao: null, areaExpertise: null, biografia: null }),
    )
  }

  private async descrever(manager: EntityManager, plano: PlanoDeNegocio): Promise<DesignacoesDaProposta> {
    const designacoes = await manager.find(DesignacaoAvaliador, {
      where: { planoDeNegocioId: plano.id, revogadoEm: IsNull() },
      relations: { avaliador: { usuario: true }, designadoPor: true },
      order: { designadoEm: 'ASC' },
    })
    const avaliacoes = await manager.find(Avaliacao, { where: { planoDeNegocioId: plano.id } })
    const situacao = new Map<string, SituacaoDaAvaliacao>(
      avaliacoes.map((avaliacao) => [avaliacao.avaliadorId, avaliacao.statusRascunho ? 'RASCUNHO' : 'FINALIZADA']),
    )
    return {
      editavel: plano.status === StatusProposta.EM_AVALIACAO,
      minimo: MIN_AVALIACOES,
      maximo: MAX_AVALIACOES,
      avaliadores: designacoes.map((designacao) => ({
        usuarioId: designacao.avaliador?.usuarioId ?? '',
        nome: designacao.avaliador?.usuario?.nome ?? '',
        email: designacao.avaliador?.usuario?.email ?? '',
        designadoEm: designacao.designadoEm,
        designadoPor: designacao.designadoPor?.nome ?? null,
        avaliacao: situacao.get(designacao.avaliadorId) ?? 'NAO_INICIADA',
      })),
    }
  }
}
