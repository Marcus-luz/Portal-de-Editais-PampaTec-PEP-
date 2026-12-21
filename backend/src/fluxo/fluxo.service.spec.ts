import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common'
import type { DataSource, EntityManager } from 'typeorm'
import type { AuthUser } from '../auth/auth.types'
import { Avaliacao } from '../database/entities/avaliacao.entity'
import { Empreendedor } from '../database/entities/empreendedor.entity'
import { HistoricoStatus } from '../database/entities/historico-status.entity'
import { PlanoDeNegocio } from '../database/entities/plano-de-negocio.entity'
import { StatusHistorico, StatusProposta, TipoUsuario } from '../database/enums'
import { Etapa, etapaDoStatus } from './etapas'
import { FluxoService } from './fluxo.service'
import { TRANSICOES, buscarTransicao } from './transicoes'

const S = StatusProposta
const gestor: AuthUser = { id: 'u-gestor', email: 'g@x.com', name: 'G', role: TipoUsuario.GESTOR }
const dono: AuthUser = { id: 'u-dono', email: 'd@x.com', name: 'D', role: TipoUsuario.EMPREENDEDOR }
const outro: AuthUser = { id: 'u-outro', email: 'o@x.com', name: 'O', role: TipoUsuario.EMPREENDEDOR }
const avaliador: AuthUser = { id: 'u-aval', email: 'a@x.com', name: 'A', role: TipoUsuario.AVALIADOR }

describe('Tabela de transições', () => {
  it('permite exatamente as transições do MVP', () => {
    const permitidas = TRANSICOES.map((t) => `${t.de}>${t.para}`).sort()
    expect(permitidas).toEqual(
      [
        'RASCUNHO>SUBMETIDO',
        'SUBMETIDO>EM_TRIAGEM',
        'EM_TRIAGEM>EM_AVALIACAO',
        'EM_TRIAGEM>PENDENTE_CORRECAO',
        'EM_TRIAGEM>REPROVADO_TRIAGEM',
        'PENDENTE_CORRECAO>EM_TRIAGEM',
        'EM_AVALIACAO>DECISAO_REGISTRADA',
        'DECISAO_REGISTRADA>RESULTADO_PUBLICADO',
      ].sort(),
    )
  })

  it('não tem saída dos estados finais', () => {
    for (const de of [S.REPROVADO_TRIAGEM, S.RESULTADO_PUBLICADO]) {
      expect(TRANSICOES.filter((t) => t.de === de)).toEqual([])
    }
  })

  it('não permite pular etapas nem voltar para rascunho', () => {
    expect(buscarTransicao(S.SUBMETIDO, S.DECISAO_REGISTRADA)).toBeUndefined()
    expect(buscarTransicao(S.EM_AVALIACAO, S.RESULTADO_PUBLICADO)).toBeUndefined()
    expect(buscarTransicao(S.EM_AVALIACAO, S.REPROVADO_TRIAGEM)).toBeUndefined()
    expect(buscarTransicao(S.SUBMETIDO, S.EM_AVALIACAO)).toBeUndefined()
    expect(buscarTransicao(S.RASCUNHO, S.EM_TRIAGEM)).toBeUndefined()
    expect(buscarTransicao(S.SUBMETIDO, S.RASCUNHO)).toBeUndefined()
    expect(buscarTransicao(S.EM_TRIAGEM, S.EM_TRIAGEM)).toBeUndefined()
  })

  it('o histórico aceita todos os status, menos RASCUNHO', () => {
    expect(Object.values(StatusHistorico)).not.toContain(S.RASCUNHO)
    expect(Object.values(StatusHistorico)).toHaveLength(Object.values(S).length - 1)
  })
})

describe('FluxoService', () => {
  let plano: { id: string; status: StatusProposta; empreendedorId: string } | null
  let avaliacoesFinalizadas: number
  let eventos: Partial<HistoricoStatus>[]

  const manager = {
    findOne: vi.fn(async (entidade: unknown) => {
      if (entidade === PlanoDeNegocio) return plano
      if (entidade === Empreendedor) return { id: 'emp-1', usuarioId: dono.id }
      // A consulta da situação pede a movimentação mais recente.
      if (entidade === HistoricoStatus) return eventos.at(-1) ?? null
      return null
    }),
    count: vi.fn(async (entidade: unknown) =>
      entidade === Avaliacao ? avaliacoesFinalizadas : 0,
    ),
    update: vi.fn(async (_entidade: unknown, _onde: unknown, dados: { status: StatusProposta }) => {
      plano!.status = dados.status
    }),
    insert: vi.fn(async (_entidade: unknown, dados: Partial<HistoricoStatus>) => {
      eventos.push(dados)
    }),
    find: vi.fn(async () => eventos),
  }
  const dataSource = {
    manager,
    transaction: vi.fn((executar: (m: EntityManager) => unknown) =>
      executar(manager as unknown as EntityManager),
    ),
  }
  const service = new FluxoService(dataSource as unknown as DataSource)

  function proposta(status: StatusProposta) {
    plano = { id: 'p-1', status, empreendedorId: 'emp-1' }
  }
  function transicionar(para: StatusProposta, usuario: AuthUser, justificativa?: string) {
    return service.transicionar({ planoId: 'p-1', para, usuario, justificativa })
  }

  beforeEach(() => {
    vi.clearAllMocks()
    eventos = []
    avaliacoesFinalizadas = 0
    proposta(S.SUBMETIDO)
  })

  it('transição válida atualiza o status e grava o histórico na mesma transação', async () => {
    const resultado = await transicionar(S.EM_TRIAGEM, gestor)

    expect(resultado).toEqual({ id: 'p-1', statusAnterior: S.SUBMETIDO, status: S.EM_TRIAGEM })
    expect(plano!.status).toBe(S.EM_TRIAGEM)
    expect(dataSource.transaction).toHaveBeenCalledTimes(1)
    expect(manager.findOne).toHaveBeenCalledWith(PlanoDeNegocio, {
      where: { id: 'p-1' },
      lock: { mode: 'pessimistic_write' },
    })
    expect(manager.insert).toHaveBeenCalledWith(HistoricoStatus, {
      planoDeNegocioId: 'p-1',
      statusAnterior: S.SUBMETIDO,
      statusNovo: S.EM_TRIAGEM,
      alteradoPorId: gestor.id,
      justificativa: null,
    })
  })

  it('usa a transação de quem chama quando recebe um manager', async () => {
    await service.transicionar(
      { planoId: 'p-1', para: S.EM_TRIAGEM, usuario: gestor },
      manager as unknown as EntityManager,
    )
    expect(dataSource.transaction).not.toHaveBeenCalled()
    expect(eventos).toHaveLength(1)
  })

  it('transição inválida é recusada sem alterar nada', async () => {
    await expect(transicionar(S.DECISAO_REGISTRADA, gestor)).rejects.toThrow(
      new ConflictException('Transição de SUBMETIDO para DECISAO_REGISTRADA não é permitida.'),
    )
    expect(plano!.status).toBe(S.SUBMETIDO)
    expect(manager.update).not.toHaveBeenCalled()
    expect(eventos).toEqual([])
  })

  it('estados finais não aceitam novas transições', async () => {
    for (const final of [S.REPROVADO_TRIAGEM, S.RESULTADO_PUBLICADO]) {
      proposta(final)
      await expect(transicionar(S.EM_TRIAGEM, gestor)).rejects.toThrow(ConflictException)
    }
    expect(eventos).toEqual([])
  })

  it('papel sem permissão para a transição recebe 403', async () => {
    await expect(transicionar(S.EM_TRIAGEM, dono)).rejects.toThrow(ForbiddenException)
    proposta(S.PENDENTE_CORRECAO)
    await expect(transicionar(S.EM_TRIAGEM, gestor)).rejects.toThrow(ForbiddenException)
    expect(eventos).toEqual([])
  })

  it('gestor não enxerga rascunho: transição e histórico respondem 404', async () => {
    proposta(S.RASCUNHO)
    await expect(transicionar(S.SUBMETIDO, gestor)).rejects.toThrow(NotFoundException)
    await expect(service.historico('p-1', gestor)).rejects.toThrow(NotFoundException)
    expect(eventos).toEqual([])
  })

  it('submissão: o empreendedor dono tira do rascunho e o histórico começa sem status anterior', async () => {
    proposta(S.RASCUNHO)
    await transicionar(S.SUBMETIDO, dono)

    expect(plano!.status).toBe(S.SUBMETIDO)
    expect(eventos).toEqual([
      expect.objectContaining({ statusAnterior: null, statusNovo: S.SUBMETIDO, alteradoPorId: dono.id }),
    ])
  })

  it('empreendedor reenvia a proposta após o ajuste', async () => {
    proposta(S.PENDENTE_CORRECAO)
    await transicionar(S.EM_TRIAGEM, dono)
    expect(eventos[0]).toMatchObject({
      statusAnterior: S.PENDENTE_CORRECAO,
      statusNovo: S.EM_TRIAGEM,
    })
  })

  it('proposta inexistente, de outro empreendedor ou pedida por avaliador responde 404', async () => {
    proposta(S.RASCUNHO)
    await expect(transicionar(S.SUBMETIDO, outro)).rejects.toThrow(NotFoundException)
    await expect(transicionar(S.SUBMETIDO, avaliador)).rejects.toThrow(NotFoundException)
    plano = null
    await expect(transicionar(S.EM_TRIAGEM, gestor)).rejects.toThrow(NotFoundException)
    expect(eventos).toEqual([])
  })

  it('reprovação na triagem e pedido de correção exigem justificativa', async () => {
    proposta(S.EM_TRIAGEM)
    await expect(transicionar(S.REPROVADO_TRIAGEM, gestor)).rejects.toThrow(BadRequestException)
    await expect(transicionar(S.PENDENTE_CORRECAO, gestor, '   ')).rejects.toThrow(
      BadRequestException,
    )
    expect(eventos).toEqual([])

    await transicionar(S.PENDENTE_CORRECAO, gestor, '  Falta o contrato social. ')
    expect(eventos[0]).toMatchObject({ justificativa: 'Falta o contrato social.' })
  })

  it('registrar a decisão exige de 1 a 7 avaliações finalizadas', async () => {
    for (const quantidade of [0, 8]) {
      proposta(S.EM_AVALIACAO)
      avaliacoesFinalizadas = quantidade
      await expect(transicionar(S.DECISAO_REGISTRADA, gestor)).rejects.toThrow(ConflictException)
    }
    expect(eventos).toEqual([])
    expect(manager.count).toHaveBeenCalledWith(Avaliacao, {
      where: { planoDeNegocioId: 'p-1', statusRascunho: false },
    })

    for (const quantidade of [1, 2, 7]) {
      proposta(S.EM_AVALIACAO)
      avaliacoesFinalizadas = quantidade
      await transicionar(S.DECISAO_REGISTRADA, gestor)
      expect(plano!.status).toBe(S.DECISAO_REGISTRADA)
    }
  })

  it('publicar o resultado só depois da decisão registrada, e só pelo gestor', async () => {
    proposta(S.EM_AVALIACAO)
    await expect(transicionar(S.RESULTADO_PUBLICADO, gestor)).rejects.toThrow(ConflictException)

    proposta(S.DECISAO_REGISTRADA)
    await expect(transicionar(S.RESULTADO_PUBLICADO, dono)).rejects.toThrow(ForbiddenException)
    await transicionar(S.RESULTADO_PUBLICADO, gestor)
    expect(plano!.status).toBe(S.RESULTADO_PUBLICADO)
    // A publicação não depende de contar as avaliações de novo.
    expect(manager.count).not.toHaveBeenCalled()
  })

  it('reprovação na triagem não depende de avaliações', async () => {
    proposta(S.EM_TRIAGEM)
    await transicionar(S.REPROVADO_TRIAGEM, gestor, 'Fora do escopo do edital.')
    expect(plano!.status).toBe(S.REPROVADO_TRIAGEM)
    expect(manager.count).not.toHaveBeenCalled()
  })

  it('historico devolve os eventos ao gestor e ao dono, e 404 aos demais', async () => {
    eventos = [
      {
        statusAnterior: null,
        statusNovo: S.SUBMETIDO,
        justificativa: null,
        alteradoEm: new Date('2026-11-11T10:00:00Z'),
        alteradoPor: { id: dono.id, nome: 'Dono' } as HistoricoStatus['alteradoPor'],
      },
    ]
    const esperado = [
      {
        statusAnterior: null,
        statusNovo: S.SUBMETIDO,
        justificativa: null,
        alteradoEm: new Date('2026-11-11T10:00:00Z'),
        // Só o nome: o identificador interno não sai da API.
        alteradoPor: { nome: 'Dono' },
      },
    ]
    expect(await service.historico('p-1', gestor)).toEqual(esperado)
    expect(await service.historico('p-1', dono)).toEqual(esperado)
    await expect(service.historico('p-1', outro)).rejects.toThrow(NotFoundException)
    await expect(service.historico('p-1', avaliador)).rejects.toThrow(NotFoundException)
  })

  describe('situacao (RF03)', () => {
    const situacoes = async () => (await service.situacao('p-1', dono)).etapas.map((etapa) => etapa.situacao)

    it('acompanha cada movimentação: etapa, status e justificativa mudam junto', async () => {
      expect(await service.situacao('p-1', dono)).toMatchObject({
        id: 'p-1',
        status: S.SUBMETIDO,
        etapa: Etapa.TRIAGEM,
        justificativa: null,
      })
      expect(await situacoes()).toEqual(['CONCLUIDA', 'ATUAL', 'PENDENTE', 'PENDENTE'])

      await transicionar(S.EM_TRIAGEM, gestor)
      await transicionar(S.PENDENTE_CORRECAO, gestor, 'Reenviar o documento pessoal.')
      expect(await service.situacao('p-1', dono)).toMatchObject({
        status: S.PENDENTE_CORRECAO,
        etapa: Etapa.TRIAGEM,
        justificativa: 'Reenviar o documento pessoal.',
      })

      await transicionar(S.EM_TRIAGEM, dono)
      await transicionar(S.EM_AVALIACAO, gestor)
      expect(await service.situacao('p-1', dono)).toMatchObject({
        status: S.EM_AVALIACAO,
        etapa: Etapa.AVALIACAO,
        justificativa: null,
      })
      expect(await situacoes()).toEqual(['CONCLUIDA', 'CONCLUIDA', 'ATUAL', 'PENDENTE'])
    })

    it('todo status tem etapa; rascunho fica em Preenchimento e decisão em Resultado', () => {
      for (const status of Object.values(S)) expect(Object.values(Etapa)).toContain(etapaDoStatus(status))
      expect(etapaDoStatus(S.RASCUNHO)).toBe(Etapa.PREENCHIMENTO)
      expect(etapaDoStatus(S.REPROVADO_TRIAGEM)).toBe(Etapa.TRIAGEM)
      expect(etapaDoStatus(S.DECISAO_REGISTRADA)).toBe(Etapa.RESULTADO)
      expect(etapaDoStatus(S.RESULTADO_PUBLICADO)).toBe(Etapa.RESULTADO)
    })

    it('usa a data da última movimentação', async () => {
      eventos = [{ statusNovo: S.SUBMETIDO, justificativa: null, alteradoEm: new Date('2026-11-11T10:00:00Z') }]
      expect((await service.situacao('p-1', dono)).atualizadoEm).toEqual(new Date('2026-11-11T10:00:00Z'))
    })

    it('só o dono e o gestor consultam; rascunho não aparece para o gestor', async () => {
      await expect(service.situacao('p-1', gestor)).resolves.toMatchObject({ status: S.SUBMETIDO })
      await expect(service.situacao('p-1', outro)).rejects.toThrow(NotFoundException)
      await expect(service.situacao('p-1', avaliador)).rejects.toThrow(NotFoundException)
      plano = null
      await expect(service.situacao('p-1', dono)).rejects.toThrow(NotFoundException)

      proposta(S.RASCUNHO)
      await expect(service.situacao('p-1', gestor)).rejects.toThrow(NotFoundException)
      await expect(service.situacao('p-1', dono)).resolves.toMatchObject({ etapa: Etapa.PREENCHIMENTO })
    })
  })
})
