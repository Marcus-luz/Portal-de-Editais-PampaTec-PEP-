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
import { AvaliacaoController } from '../src/avaliacao/avaliacao.controller'
import { AvaliacaoService } from '../src/avaliacao/avaliacao.service'
import { CommonModule } from '../src/common/common.module'
import { TipoUsuario } from '../src/database/enums'
import { UsersService } from '../src/users/users.service'
import { cookieDe, usuariosDaSessao } from './sessao-de-teste'

const ID = '11111111-1111-4111-8111-111111111111'
const corpo = { notas: { inovacao: 5, modeloNegocio: 3, equipe: 4, impacto: 4, viabilidade: 4 }, parecer: 'Parecer.' }

// O serviço é simulado: aqui se testa a camada HTTP (papéis e validação).
const service = {
  consultar: vi.fn(async () => ({ rubrica: {}, avaliacao: null, podeAvaliar: true })),
  finalizar: vi.fn(async () => ({ id: 'a-1', finalizada: true })),
  salvarRascunho: vi.fn(async () => ({ id: 'a-1', finalizada: false })),
}

@Module({
  imports: [CommonModule, JwtModule.register({ secret: 'segredo-de-teste' })],
  controllers: [AvaliacaoController],
  providers: [
    AuthService,
    VerificadorDeSenha,
    JwtAuthGuard,
    RolesGuard,
    { provide: UsersService, useValue: usuariosDaSessao },
    { provide: AvaliacaoService, useValue: service },
  ],
})
class AvaliacaoTestModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(cookieParser()).forRoutes('*')
  }
}

describe('Rotas da avaliação (sem banco)', () => {
  let app: INestApplication
  let cookies: Record<'empreendedor' | 'gestor' | 'avaliador', string>
  const http = () => request(app.getHttpServer())
  const rota = `/propostas/${ID}/avaliacao`

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AvaliacaoTestModule] }).compile()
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

  it('sem login responde 401', async () => {
    await http().get(rota).expect(401)
    await http().post(rota).send(corpo).expect(401)
  })

  it('empreendedor e gestor não consultam nem registram avaliação', async () => {
    for (const cookie of [cookies.empreendedor, cookies.gestor]) {
      await http().get(rota).set('Cookie', cookie).expect(403)
      await http().post(rota).set('Cookie', cookie).send(corpo).expect(403)
    }
    expect(service.consultar).not.toHaveBeenCalled()
    expect(service.finalizar).not.toHaveBeenCalled()
  })

  it('avaliador consulta e registra em nome da própria sessão', async () => {
    const avaliador = expect.objectContaining({ id: 'u-AVALIADOR', role: 'AVALIADOR' })
    await http().get(rota).set('Cookie', cookies.avaliador).expect(200)
    expect(service.consultar).toHaveBeenCalledWith(ID, avaliador)

    await http().post(rota).set('Cookie', cookies.avaliador).send(corpo).expect(201)
    expect(service.finalizar).toHaveBeenCalledWith(ID, corpo, avaliador)
  })

  it.each([
    ['notas que não são objeto', { ...corpo, notas: 'cinco' }],
    ['notas em lista', { ...corpo, notas: [5, 3, 4, 4, 4] }],
    ['parecer que não é texto', { ...corpo, parecer: { texto: 'x' } }],
    ['avaliador informado no corpo', { ...corpo, avaliadorId: ID }],
    ['total informado no corpo', { ...corpo, notaTotal: 5 }],
    ['situação informada no corpo', { ...corpo, statusRascunho: false }],
  ])('recusa %s com 400', async (_caso, invalido) => {
    await http().post(rota).set('Cookie', cookies.avaliador).send(invalido).expect(400)
    expect(service.finalizar).not.toHaveBeenCalled()
  })

  it('rascunho: só o avaliador salva, em nome da própria sessão, e aceita dados parciais', async () => {
    await http().put(rota).send({}).expect(401)
    for (const cookie of [cookies.empreendedor, cookies.gestor]) {
      await http().put(rota).set('Cookie', cookie).send({ notas: { inovacao: 3 } }).expect(403)
    }
    expect(service.salvarRascunho).not.toHaveBeenCalled()

    await http().put(rota).set('Cookie', cookies.avaliador).send({ notas: { inovacao: 3 }, parecer: null }).expect(200)
    expect(service.salvarRascunho).toHaveBeenCalledWith(
      ID,
      { notas: { inovacao: 3 }, parecer: null },
      expect.objectContaining({ id: 'u-AVALIADOR', role: 'AVALIADOR' }),
    )
    await http().put(rota).set('Cookie', cookies.avaliador).send({}).expect(200)
    expect(service.finalizar).not.toHaveBeenCalled()
  })

  it('rascunho: recusa formato inválido e campos que não são do avaliador', async () => {
    for (const corpoInvalido of [{ notas: 'cinco' }, { notas: [1] }, { parecer: 5 }, { statusRascunho: false }, { avaliadorId: ID }, { notaTotal: 5 }]) {
      await http().put(rota).set('Cookie', cookies.avaliador).send(corpoInvalido).expect(400)
    }
    await http().put(rota).set('Cookie', cookies.avaliador).expect(400)
    await http().put('/propostas/abc/avaliacao').set('Cookie', cookies.avaliador).send({}).expect(400)
    expect(service.salvarRascunho).not.toHaveBeenCalled()
  })

  it('id que não é UUID e requisição sem corpo respondem 400', async () => {
    await http().get('/propostas/abc/avaliacao').set('Cookie', cookies.avaliador).expect(400)
    await http().post(rota).set('Cookie', cookies.avaliador).expect(400)
    expect(service.finalizar).not.toHaveBeenCalled()
  })
})
