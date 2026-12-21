import { ConflictException, NotFoundException } from '@nestjs/common'
import { FindOperator, type DataSource, type EntityManager } from 'typeorm'
import type { AuthUser } from '../auth/auth.types'
import { Avaliacao } from '../database/entities/avaliacao.entity'
import { Avaliador } from '../database/entities/avaliador.entity'
import { DesignacaoAvaliador } from '../database/entities/designacao-avaliador.entity'
import { PlanoDeNegocio } from '../database/entities/plano-de-negocio.entity'
import { Usuario } from '../database/entities/usuario.entity'
import { StatusProposta, TipoUsuario } from '../database/enums'
import { DesignacaoService } from './designacao.service'

const gestor: AuthUser = { id: 'u-gestor', email: 'g@x.com', name: 'Marta', role: TipoUsuario.GESTOR }
const S = StatusProposta
type Linha = Record<string, unknown>
const ENTIDADE = Symbol('entidade')

/** Banco em memória com o subconjunto do EntityManager usado pelo serviço. */
function criarBanco() {
  const tabelas = new Map<unknown, Linha[]>()
  let sequencia = 0
  const linhas = (entidade: unknown) => {
    if (!tabelas.has(entidade)) tabelas.set(entidade, [])
    return tabelas.get(entidade)!
  }
  const casa = (linha: Linha, where: Linha = {}) =>
    Object.entries(where).every(([campo, valor]) =>
      valor instanceof FindOperator ? linha[campo] === null : linha[campo] === valor,
    )
  const buscar = (entidade: unknown, where?: Linha) => {
    const achadas = linhas(entidade).filter((linha) => casa(linha, where))
    if (entidade !== DesignacaoAvaliador) return achadas
    // Mesmas relações que o serviço pede ao listar as designações.
    return achadas.map((designacao) => {
      const avaliador = linhas(Avaliador).find((a) => a.id === designacao.avaliadorId)
      return {
        ...designacao,
        avaliador: { ...avaliador, usuario: linhas(Usuario).find((u) => u.id === avaliador?.usuarioId) },
        designadoPor: linhas(Usuario).find((u) => u.id === designacao.designadoPorId),
      }
    })
  }
  const manager = {
    findOne: vi.fn(async (entidade: unknown, opcoes: { where?: Linha }) => buscar(entidade, opcoes.where)[0] ?? null),
    find: vi.fn(async (entidade: unknown, opcoes: { where?: Linha } = {}) => buscar(entidade, opcoes.where)),
    count: vi.fn(async (entidade: unknown, opcoes: { where?: Linha }) => buscar(entidade, opcoes.where).length),
    create: vi.fn((entidade: unknown, dados: Linha) => ({ ...dados, [ENTIDADE]: entidade })),
    save: vi.fn(async (linha: Linha & { [ENTIDADE]?: unknown }) => {
      Object.assign(linha, { id: `id-${++sequencia}`, designadoEm: new Date(2026, 10, sequencia) })
      linhas(linha[ENTIDADE]).push(linha)
      return linha
    }),
    update: vi.fn(async (entidade: unknown, where: Linha, dados: Linha) => {
      for (const linha of linhas(entidade).filter((l) => casa(l, where))) Object.assign(linha, dados)
    }),
  }
  const inserir = <T extends Linha>(entidade: unknown, linha: T): T => {
    linhas(entidade).push(linha)
    return linha
  }
  return { manager, inserir, linhas }
}

describe('DesignacaoService', () => {
  let banco: ReturnType<typeof criarBanco>
  let service: DesignacaoService

  const avaliador = (n: number, campos: Linha = {}) =>
    banco.inserir(Usuario, {
      id: `u-av${n}`,
      nome: `Avaliador ${n}`,
      email: `av${n}@x.com`,
      tipoUsuario: TipoUsuario.AVALIADOR,
      ativo: true,
      ...campos,
    })
  const nomes = async () => (await service.listarDaProposta('p-1')).avaliadores.map((a) => a.nome)
  const ativas = () => banco.linhas(DesignacaoAvaliador).filter((d) => d.revogadoEm === null)

  beforeEach(() => {
    banco = criarBanco()
    const dataSource = {
      manager: banco.manager,
      transaction: (executar: (m: EntityManager) => unknown) => executar(banco.manager as unknown as EntityManager),
    }
    service = new DesignacaoService(dataSource as unknown as DataSource)
    banco.inserir(PlanoDeNegocio, { id: 'p-1', status: S.EM_AVALIACAO })
    banco.inserir(Usuario, { id: gestor.id, nome: 'Marta', email: 'g@x.com', tipoUsuario: TipoUsuario.GESTOR, ativo: true })
    for (let n = 1; n <= 8; n++) avaliador(n)
  })

  it('lista só usuários ativos com perfil de avaliador, com os dados do cadastro', async () => {
    avaliador(9, { ativo: false })
    banco.inserir(Usuario, { id: 'u-emp', nome: 'Ana', email: 'e@x.com', tipoUsuario: TipoUsuario.EMPREENDEDOR, ativo: true })
    banco.inserir(Avaliador, { id: 'av-2', usuarioId: 'u-av2', instituicao: 'Unipampa', areaExpertise: 'IoT' })

    const lista = await service.listarAvaliadores()

    expect(lista).toHaveLength(8)
    expect(lista[1]).toEqual({
      usuarioId: 'u-av2',
      nome: 'Avaliador 2',
      email: 'av2@x.com',
      instituicao: 'Unipampa',
      areaExpertise: 'IoT',
    })
    expect(lista[0]).toMatchObject({ instituicao: null, areaExpertise: null })
  })

  it('designa, registra quem designou e cria o cadastro de avaliador na primeira vez', async () => {
    const resultado = await service.designar('p-1', 'u-av1', gestor)

    expect(resultado).toMatchObject({ editavel: true, minimo: 1, maximo: 7 })
    expect(resultado.avaliadores).toEqual([
      expect.objectContaining({
        usuarioId: 'u-av1',
        nome: 'Avaliador 1',
        designadoPor: 'Marta',
        avaliacao: 'NAO_INICIADA',
      }),
    ])
    expect(banco.linhas(Avaliador)).toEqual([expect.objectContaining({ usuarioId: 'u-av1' })])
    expect(ativas()).toEqual([expect.objectContaining({ planoDeNegocioId: 'p-1', designadoPorId: gestor.id })])
  })

  it('impede designar duas vezes o mesmo avaliador para a mesma proposta', async () => {
    await service.designar('p-1', 'u-av1', gestor)
    await expect(service.designar('p-1', 'u-av1', gestor)).rejects.toThrow(ConflictException)
    expect(ativas()).toHaveLength(1)
  })

  it('aceita até 7 avaliadores e recusa o oitavo', async () => {
    for (let n = 1; n <= 7; n++) await service.designar('p-1', `u-av${n}`, gestor)
    await expect(service.designar('p-1', 'u-av8', gestor)).rejects.toThrow(/máximo/)
    expect(ativas()).toHaveLength(7)
  })

  it('remove a designação sem apagar a linha, e designar de novo a reativa', async () => {
    await service.designar('p-1', 'u-av1', gestor)
    await service.designar('p-1', 'u-av2', gestor)

    const depois = await service.remover('p-1', 'u-av1')
    expect(depois.avaliadores.map((a) => a.nome)).toEqual(['Avaliador 2'])
    expect(banco.linhas(DesignacaoAvaliador)).toHaveLength(2)
    expect(banco.linhas(DesignacaoAvaliador)[0].revogadoEm).toBeInstanceOf(Date)

    await service.designar('p-1', 'u-av1', gestor)
    expect(await nomes()).toEqual(expect.arrayContaining(['Avaliador 1', 'Avaliador 2']))
    expect(banco.linhas(DesignacaoAvaliador)).toHaveLength(2)
  })

  it('remover quem não está designado responde 404', async () => {
    await expect(service.remover('p-1', 'u-av1')).rejects.toThrow(NotFoundException)
    await service.designar('p-1', 'u-av1', gestor)
    await service.remover('p-1', 'u-av1')
    await expect(service.remover('p-1', 'u-av1')).rejects.toThrow(NotFoundException)
    await expect(service.remover('p-1', 'u-nao-existe')).rejects.toThrow(NotFoundException)
  })

  it('quem já enviou a avaliação não pode ser removido; rascunho de avaliação não impede', async () => {
    await service.designar('p-1', 'u-av1', gestor)
    await service.designar('p-1', 'u-av2', gestor)
    const [av1, av2] = banco.linhas(Avaliador)
    banco.inserir(Avaliacao, { planoDeNegocioId: 'p-1', avaliadorId: av1.id, statusRascunho: false })
    banco.inserir(Avaliacao, { planoDeNegocioId: 'p-1', avaliadorId: av2.id, statusRascunho: true })

    expect((await service.listarDaProposta('p-1')).avaliadores.map((a) => a.avaliacao)).toEqual(['FINALIZADA', 'RASCUNHO'])
    await expect(service.remover('p-1', 'u-av1')).rejects.toThrow(/já enviou a avaliação/)
    await expect(service.remover('p-1', 'u-av2')).resolves.toBeDefined()
    expect(await nomes()).toEqual(['Avaliador 1'])
  })

  it('só aceita usuário ativo com perfil de avaliador', async () => {
    banco.inserir(Usuario, { id: 'u-emp', nome: 'Ana', email: 'e@x.com', tipoUsuario: TipoUsuario.EMPREENDEDOR, ativo: true })
    avaliador(9, { ativo: false })
    for (const usuarioId of ['u-emp', gestor.id, 'u-av9', 'u-nao-existe']) {
      await expect(service.designar('p-1', usuarioId, gestor)).rejects.toThrow(NotFoundException)
    }
    expect(banco.linhas(DesignacaoAvaliador)).toEqual([])
  })

  it.each([S.SUBMETIDO, S.EM_TRIAGEM, S.PENDENTE_CORRECAO, S.REPROVADO_TRIAGEM, S.DECISAO_REGISTRADA, S.RESULTADO_PUBLICADO])(
    'proposta em %s não aceita designar nem remover, mas permite consultar',
    async (status) => {
      banco.linhas(PlanoDeNegocio)[0].status = status
      await expect(service.designar('p-1', 'u-av1', gestor)).rejects.toThrow(ConflictException)
      await expect(service.remover('p-1', 'u-av1')).rejects.toThrow(ConflictException)
      expect(await service.listarDaProposta('p-1')).toMatchObject({ editavel: false, avaliadores: [] })
    },
  )

  it('rascunho e proposta inexistente respondem como não encontrada', async () => {
    banco.linhas(PlanoDeNegocio)[0].status = S.RASCUNHO
    await expect(service.listarDaProposta('p-1')).rejects.toThrow(NotFoundException)
    await expect(service.designar('p-1', 'u-av1', gestor)).rejects.toThrow(NotFoundException)
    await expect(service.listarDaProposta('p-9')).rejects.toThrow(NotFoundException)
  })
})
