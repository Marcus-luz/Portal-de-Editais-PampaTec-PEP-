import { ForbiddenException } from '@nestjs/common'
import { FindOperator, type DataSource, type EntityManager } from 'typeorm'
import type { AuthUser } from '../auth/auth.types'
import { Avaliacao } from '../database/entities/avaliacao.entity'
import { Avaliador } from '../database/entities/avaliador.entity'
import { DesignacaoAvaliador } from '../database/entities/designacao-avaliador.entity'
import { StatusProposta, TipoUsuario } from '../database/enums'
import { AcessoDoAvaliadorService } from './acesso.service'

type Linha = Record<string, unknown>
const usuario = (id: string, role = TipoUsuario.AVALIADOR): AuthUser => ({ id, email: `${id}@x.com`, name: id, role })
const ana = usuario('u-ana')
const bruno = usuario('u-bruno')

describe('AcessoDoAvaliadorService', () => {
  let tabelas: Map<unknown, Linha[]>
  const linhas = (entidade: unknown) => tabelas.get(entidade) ?? []
  const casa = (linha: Linha, where: Linha = {}) =>
    Object.entries(where).every(([campo, valor]) =>
      valor instanceof FindOperator ? linha[campo] === null : linha[campo] === valor,
    )
  const manager = {
    findOne: vi.fn(async (entidade: unknown, opcoes: { where?: Linha }) =>
      linhas(entidade).find((linha) => casa(linha, opcoes.where)) ?? null,
    ),
    find: vi.fn(async (entidade: unknown, opcoes: { where?: Linha }) =>
      linhas(entidade).filter((linha) => casa(linha, opcoes.where)),
    ),
  }
  const service = new AcessoDoAvaliadorService({ manager } as unknown as DataSource)

  const plano = (id: string, status = StatusProposta.EM_AVALIACAO) => ({
    id,
    titulo: `Proposta ${id}`,
    status,
    edital: { id: 'ed-1', numeroEdital: '001/2026', titulo: 'Edital', descricao: 'interno' },
    resumoExecutivo: 'não deve aparecer na lista',
  })
  const designar = (planoId: string, avaliadorId: string, revogadoEm: Date | null = null, dia = 1) =>
    linhas(DesignacaoAvaliador).push({
      id: `des-${planoId}-${avaliadorId}`,
      planoDeNegocioId: planoId,
      avaliadorId,
      revogadoEm,
      designadoEm: new Date(2026, 10, dia),
      planoDeNegocio: plano(planoId),
    })

  beforeEach(() => {
    vi.clearAllMocks()
    tabelas = new Map<unknown, Linha[]>([
      [Avaliador, [{ id: 'av-ana', usuarioId: ana.id }, { id: 'av-bruno', usuarioId: bruno.id }]],
      [DesignacaoAvaliador, []],
      [Avaliacao, []],
    ])
    // Ana avalia a p-1 e a p-2; Bruno, a p-2 e a p-3.
    designar('p-1', 'av-ana', null, 1)
    designar('p-2', 'av-ana', null, 2)
    designar('p-2', 'av-bruno', null, 2)
    designar('p-3', 'av-bruno', null, 3)
  })

  describe('exigirDesignacao', () => {
    it('aceita o avaliador designado e devolve a designação', async () => {
      await expect(service.exigirDesignacao('p-1', ana)).resolves.toMatchObject({ id: 'des-p-1-av-ana' })
      await expect(service.exigirDesignacao('p-2', bruno)).resolves.toMatchObject({ avaliadorId: 'av-bruno' })
    })

    it('recusa com 403 a proposta de outro avaliador e a que não existe, com a mesma mensagem', async () => {
      const erros = await Promise.all(
        [service.exigirDesignacao('p-3', ana), service.exigirDesignacao('p-1', bruno), service.exigirDesignacao('p-999', ana)].map(
          (pedido) => pedido.catch((erro: unknown) => erro),
        ),
      )
      for (const erro of erros) expect(erro).toBeInstanceOf(ForbiddenException)
      expect(new Set(erros.map((erro) => (erro as ForbiddenException).message)).size).toBe(1)
    })

    it('designação revogada deixa de dar acesso na hora', async () => {
      await expect(service.exigirDesignacao('p-1', ana)).resolves.toBeDefined()
      linhas(DesignacaoAvaliador)[0].revogadoEm = new Date()
      await expect(service.exigirDesignacao('p-1', ana)).rejects.toThrow(ForbiddenException)
    })

    it('recusa quem não tem perfil de avaliador, mesmo com cadastro e designação', async () => {
      for (const papel of [TipoUsuario.GESTOR, TipoUsuario.EMPREENDEDOR]) {
        await expect(service.exigirDesignacao('p-1', usuario(ana.id, papel))).rejects.toThrow(ForbiddenException)
      }
      expect(manager.findOne).not.toHaveBeenCalled()
    })

    it('recusa usuário avaliador sem cadastro de avaliador', async () => {
      await expect(service.exigirDesignacao('p-1', usuario('u-novo'))).rejects.toThrow(ForbiddenException)
    })

    it('usa o manager recebido, para valer dentro da transação de quem chama', async () => {
      const outro = { findOne: vi.fn(async () => null) }
      await expect(service.exigirDesignacao('p-1', ana, outro as unknown as EntityManager)).rejects.toThrow(ForbiddenException)
      expect(outro.findOne).toHaveBeenCalled()
      expect(manager.findOne).not.toHaveBeenCalled()
    })
  })

  describe('propostasAtribuidas', () => {
    it('cada avaliador vê só as suas propostas', async () => {
      expect((await service.propostasAtribuidas(ana)).map((p) => p.id).sort()).toEqual(['p-1', 'p-2'])
      expect((await service.propostasAtribuidas(bruno)).map((p) => p.id).sort()).toEqual(['p-2', 'p-3'])
    })

    it('designação revogada some da lista', async () => {
      linhas(DesignacaoAvaliador)[0].revogadoEm = new Date()
      expect((await service.propostasAtribuidas(ana)).map((p) => p.id)).toEqual(['p-2'])
    })

    it('mostra a situação da avaliação do próprio avaliador, não a dos outros', async () => {
      linhas(Avaliacao).push(
        { planoDeNegocioId: 'p-2', avaliadorId: 'av-ana', statusRascunho: true },
        { planoDeNegocioId: 'p-2', avaliadorId: 'av-bruno', statusRascunho: false },
      )
      const daAna = await service.propostasAtribuidas(ana)
      expect(daAna.find((p) => p.id === 'p-2')?.avaliacao).toBe('RASCUNHO')
      expect(daAna.find((p) => p.id === 'p-1')?.avaliacao).toBe('NAO_INICIADA')
      expect((await service.propostasAtribuidas(bruno)).find((p) => p.id === 'p-2')?.avaliacao).toBe('FINALIZADA')
    })

    it('a lista traz só o necessário para identificar a proposta', async () => {
      const [primeira] = await service.propostasAtribuidas(ana)
      expect(Object.keys(primeira).sort()).toEqual(['avaliacao', 'designadoEm', 'edital', 'etapa', 'id', 'status', 'titulo'])
      expect(primeira.edital).toEqual({ id: 'ed-1', numeroEdital: '001/2026', titulo: 'Edital' })
      expect(primeira.etapa).toEqual({ id: 'AVALIACAO', rotulo: 'Avaliação' })
    })

    it('avaliador sem cadastro ou sem designações recebe lista vazia', async () => {
      expect(await service.propostasAtribuidas(usuario('u-novo'))).toEqual([])
      tabelas.set(DesignacaoAvaliador, [])
      expect(await service.propostasAtribuidas(ana)).toEqual([])
    })
  })
})
