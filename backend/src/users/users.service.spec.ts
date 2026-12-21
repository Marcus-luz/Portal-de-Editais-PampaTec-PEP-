import { UnauthorizedException } from '@nestjs/common'
import { QueryFailedError, type Repository } from 'typeorm'
import { Usuario } from '../database/entities/usuario.entity'
import { TipoUsuario } from '../database/enums'
import { UsersService } from './users.service'

function usuario(dados: Partial<Usuario>): Usuario {
  return Object.assign(new Usuario(), {
    id: 'id-1',
    nome: 'Maria',
    email: 'maria@exemplo.com',
    senhaHash: null,
    googleSub: null,
    tipoUsuario: TipoUsuario.EMPREENDEDOR,
    ativo: true,
    ...dados,
  })
}

describe('UsersService', () => {
  const repo = {
    findOne: vi.fn(),
    create: vi.fn((dados: Partial<Usuario>) => usuario({ id: 'novo', ...dados })),
    save: vi.fn(async (entidade: Usuario) => entidade),
  }
  const service = new UsersService(repo as unknown as Repository<Usuario>)
  const perfil = { googleSub: 'g-1', email: ' Maria@Exemplo.com ', name: 'Maria G.' }

  /** Simula a busca: primeiro por conta Google, depois por e-mail. */
  function existentes(porGoogle: Usuario | null, porEmail: Usuario | null) {
    repo.findOne.mockImplementation(async ({ where }: { where: Partial<Usuario> }) =>
      'googleSub' in where ? porGoogle : porEmail,
    )
  }

  beforeEach(() => vi.clearAllMocks())

  it('busca usuário ativo pelo e-mail normalizado', async () => {
    repo.findOne.mockResolvedValue(null)
    await service.findActiveByEmail('  Maria@Exemplo.COM ')
    expect(repo.findOne).toHaveBeenCalledWith({
      where: { email: 'maria@exemplo.com', ativo: true },
    })
  })

  it('busca o usuário da sessão pelo id, só se estiver ativo', async () => {
    const id = '11111111-1111-4111-8111-111111111111'
    const maria = usuario({ id, tipoUsuario: TipoUsuario.GESTOR })
    repo.findOne.mockResolvedValue(maria)
    expect(await service.findActiveById(id)).toBe(maria)
    expect(repo.findOne).toHaveBeenCalledWith({ where: { id, ativo: true } })

    repo.findOne.mockResolvedValue(null)
    expect(await service.findActiveById('22222222-2222-4222-8222-222222222222')).toBeNull()
  })

  it.each([['texto', 'abc'], ['vazio', ''], ['número', 12], ['ausente', undefined], ['com aspas', "x' OR '1'='1"], ['objeto', { id: 1 }]])(
    'id fora do formato (%s) não é de ninguém e nem chega ao banco',
    async (_caso, id) => {
      expect(await service.findActiveById(id)).toBeNull()
      expect(repo.findOne).not.toHaveBeenCalled()
    },
  )

  describe('findOrCreateGoogleUser', () => {
    it('cria um EMPREENDEDOR sem senha quando a conta é nova', async () => {
      existentes(null, null)
      const criado = await service.findOrCreateGoogleUser(perfil)

      expect(repo.create).toHaveBeenCalledWith({
        nome: 'Maria G.',
        email: 'maria@exemplo.com',
        senhaHash: null,
        googleSub: 'g-1',
        tipoUsuario: TipoUsuario.EMPREENDEDOR,
        ativo: true,
      })
      expect(criado.tipoUsuario).toBe(TipoUsuario.EMPREENDEDOR)
    })

    it('devolve o usuário já vinculado sem alterar seus dados', async () => {
      const gestor = usuario({ googleSub: 'g-1', tipoUsuario: TipoUsuario.GESTOR })
      existentes(gestor, null)

      expect(await service.findOrCreateGoogleUser(perfil)).toBe(gestor)
      expect(gestor.nome).toBe('Maria')
      expect(gestor.tipoUsuario).toBe(TipoUsuario.GESTOR)
      expect(repo.save).not.toHaveBeenCalled()
    })

    it('vincula a conta Google a um usuário existente com o mesmo e-mail', async () => {
      const local = usuario({ senhaHash: 'hash', tipoUsuario: TipoUsuario.AVALIADOR })
      existentes(null, local)

      const vinculado = await service.findOrCreateGoogleUser(perfil)
      expect(vinculado.googleSub).toBe('g-1')
      expect(vinculado.nome).toBe('Maria')
      expect(vinculado.senhaHash).toBe('hash')
      expect(vinculado.tipoUsuario).toBe(TipoUsuario.AVALIADOR)
      expect(repo.save).toHaveBeenCalledWith(local)
    })

    it('recusa quando o e-mail já está vinculado a outra conta Google', async () => {
      const outro = usuario({ googleSub: 'g-outro' })
      existentes(null, outro)

      await expect(service.findOrCreateGoogleUser(perfil)).rejects.toThrow(
        UnauthorizedException,
      )
      expect(outro.googleSub).toBe('g-outro')
      expect(repo.save).not.toHaveBeenCalled()
    })

    it('grava o nome da conta Google sem caracteres invisíveis', async () => {
      existentes(null, null)
      const criado = await service.findOrCreateGoogleUser({ ...perfil, name: 'Ma\u202Eria\u200B G.' })
      expect(criado.nome).toBe('Maria G.')

      const semNome = await service.findOrCreateGoogleUser({ ...perfil, name: '\u3164\u200B' })
      expect(semNome.nome).toBe('maria@exemplo.com')
    })

    it('dois primeiros logins simultâneos: quem perde a corrida usa a conta já criada', async () => {
      const criadoPeloOutro = usuario({ id: 'do-outro', googleSub: 'g-1' })
      // Na primeira consulta a conta ainda não existe; na segunda, já.
      let consultas = 0
      repo.findOne.mockImplementation(async () => (consultas++ < 2 ? null : criadoPeloOutro))
      repo.save.mockRejectedValueOnce(
        new QueryFailedError('INSERT', [], Object.assign(new Error('duplicado'), { code: '23505' })),
      )

      expect(await service.findOrCreateGoogleUser(perfil)).toBe(criadoPeloOutro)
      expect(repo.save).toHaveBeenCalledTimes(1)
    })

    it('outro erro do banco na criação não é engolido', async () => {
      existentes(null, null)
      repo.save.mockRejectedValueOnce(new Error('banco fora do ar'))
      await expect(service.findOrCreateGoogleUser(perfil)).rejects.toThrow('banco fora do ar')
    })

    it('recusa usuário inativo, vinculado ou não', async () => {
      existentes(usuario({ googleSub: 'g-1', ativo: false }), null)
      await expect(service.findOrCreateGoogleUser(perfil)).rejects.toThrow(
        UnauthorizedException,
      )

      existentes(null, usuario({ ativo: false }))
      await expect(service.findOrCreateGoogleUser(perfil)).rejects.toThrow(
        UnauthorizedException,
      )
      expect(repo.save).not.toHaveBeenCalled()
    })
  })
})
