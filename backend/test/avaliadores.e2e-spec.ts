import {
  INestApplication,
  MiddlewareConsumer,
  Module,
  NestModule,
} from '@nestjs/common'
import { JwtModule, JwtService } from '@nestjs/jwt'
import { Test } from '@nestjs/testing'
import cookieParser from 'cookie-parser'
import request from 'supertest'
import { AuthService } from '../src/auth/auth.service'
import { VerificadorDeSenha } from '../src/auth/verificador-de-senha.service'
import { JwtAuthGuard } from '../src/auth/jwt-auth.guard'
import { RolesGuard } from '../src/auth/roles.guard'
import { AcessoController } from '../src/avaliadores/acesso.controller'
import { AcessoDoAvaliadorService } from '../src/avaliadores/acesso.service'
import { DesignacaoController } from '../src/avaliadores/designacao.controller'
import { DesignacaoService } from '../src/avaliadores/designacao.service'
import { CommonModule } from '../src/common/common.module'
import { TipoUsuario } from '../src/database/enums'
import { UsersService } from '../src/users/users.service'
import { cookieDe, usuariosDaSessao } from './sessao-de-teste'

const ID = '11111111-1111-4111-8111-111111111111'
const AVALIADOR = '22222222-2222-4222-8222-222222222222'
const vazio = { editavel: true, minimo: 1, maximo: 7, avaliadores: [] }

// O serviço é simulado: aqui se testa a camada HTTP (papéis e validação).
const service = {
  listarAvaliadores: vi.fn(async () => []),
  listarDaProposta: vi.fn(async () => vazio),
  designar: vi.fn(async () => vazio),
  remover: vi.fn(async () => vazio),
}

const acesso = { propostasAtribuidas: vi.fn(async () => []) }

@Module({
  imports: [CommonModule, JwtModule.register({ secret: 'segredo-de-teste' })],
  controllers: [DesignacaoController, AcessoController],
  providers: [
    AuthService,
    VerificadorDeSenha,
    JwtAuthGuard,
    RolesGuard,
    { provide: UsersService, useValue: usuariosDaSessao },
    { provide: DesignacaoService, useValue: service },
    { provide: AcessoDoAvaliadorService, useValue: acesso },
  ],
})
class AvaliadoresTestModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(cookieParser()).forRoutes('*')
  }
}

describe('Rotas da designação de avaliadores (sem banco)', () => {
  let app: INestApplication
  let cookies: Record<'empreendedor' | 'gestor' | 'avaliador', string>
  const http = () => request(app.getHttpServer())
  const rota = `/propostas/${ID}/avaliadores`

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AvaliadoresTestModule] }).compile()
    app = moduleRef.createNestApplication({ logger: false })
    await app.init()
    const jwt = moduleRef.get(JwtService)
    const cookie = (role: TipoUsuario) => cookieDe(jwt, role)
    cookies = {
      empreendedor: cookie(TipoUsuario.EMPREENDEDOR),
      gestor: cookie(TipoUsuario.GESTOR),
      avaliador: cookie(TipoUsuario.AVALIADOR),
    }
  })

  afterAll(async () => {
    await app.close()
  })

  beforeEach(() => vi.clearAllMocks())

  it('sem login, tudo responde 401', async () => {
    await http().get('/avaliadores').expect(401)
    await http().get(rota).expect(401)
    await http().post(rota).send({ usuarioId: AVALIADOR }).expect(401)
    await http().delete(`${rota}/${AVALIADOR}`).expect(401)
  })

  it('empreendedor e avaliador não listam, não designam e não removem', async () => {
    for (const cookie of [cookies.empreendedor, cookies.avaliador]) {
      await http().get('/avaliadores').set('Cookie', cookie).expect(403)
      await http().get(rota).set('Cookie', cookie).expect(403)
      await http().post(rota).set('Cookie', cookie).send({ usuarioId: AVALIADOR }).expect(403)
      await http().delete(`${rota}/${AVALIADOR}`).set('Cookie', cookie).expect(403)
    }
    for (const metodo of Object.values(service)) expect(metodo).not.toHaveBeenCalled()
  })

  it('gestor lista, designa em seu nome e remove', async () => {
    await http().get('/avaliadores').set('Cookie', cookies.gestor).expect(200)
    await http().get(rota).set('Cookie', cookies.gestor).expect(200)
    expect(service.listarDaProposta).toHaveBeenCalledWith(ID)

    await http().post(rota).set('Cookie', cookies.gestor).send({ usuarioId: AVALIADOR }).expect(201)
    expect(service.designar).toHaveBeenCalledWith(
      ID,
      AVALIADOR,
      expect.objectContaining({ id: 'u-GESTOR', role: 'GESTOR' }),
    )

    await http().delete(`${rota}/${AVALIADOR}`).set('Cookie', cookies.gestor).expect(200)
    expect(service.remover).toHaveBeenCalledWith(ID, AVALIADOR)
  })

  it.each([
    ['sem avaliador', {}],
    ['avaliador que não é UUID', { usuarioId: "1' OR '1'='1" }],
    ['lista de avaliadores', { usuarioId: [AVALIADOR] }],
    ['quem designou informado no corpo', { usuarioId: AVALIADOR, designadoPorId: ID }],
  ])('recusa %s com 400', async (_caso, corpo) => {
    await http().post(rota).set('Cookie', cookies.gestor).send(corpo).expect(400)
    expect(service.designar).not.toHaveBeenCalled()
  })

  it('propostas atribuídas: só o avaliador, e sempre as da própria sessão', async () => {
    await http().get('/avaliador/propostas').expect(401)
    await http().get('/avaliador/propostas').set('Cookie', cookies.gestor).expect(403)
    await http().get('/avaliador/propostas').set('Cookie', cookies.empreendedor).expect(403)
    expect(acesso.propostasAtribuidas).not.toHaveBeenCalled()

    // Um id de usuário na consulta não muda de quem é a lista.
    await http().get('/avaliador/propostas?usuarioId=u-GESTOR').set('Cookie', cookies.avaliador).expect(200)
    expect(acesso.propostasAtribuidas).toHaveBeenCalledWith(expect.objectContaining({ id: 'u-AVALIADOR', role: 'AVALIADOR' }))
  })

  it('ids que não são UUID respondem 400', async () => {
    await http().get('/propostas/abc/avaliadores').set('Cookie', cookies.gestor).expect(400)
    await http().delete(`${rota}/abc`).set('Cookie', cookies.gestor).expect(400)
    await http().post('/propostas/abc/avaliadores').set('Cookie', cookies.gestor).send({ usuarioId: AVALIADOR }).expect(400)
    expect(service.remover).not.toHaveBeenCalled()
  })
})
