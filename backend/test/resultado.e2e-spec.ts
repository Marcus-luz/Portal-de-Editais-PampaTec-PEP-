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
import { CommonModule } from '../src/common/common.module'
import { TipoUsuario } from '../src/database/enums'
import { ResultadoController } from '../src/resultado/resultado.controller'
import { ResultadoService } from '../src/resultado/resultado.service'
import { UsersService } from '../src/users/users.service'
import { cookieDe, usuariosDaSessao } from './sessao-de-teste'

const ID = '11111111-1111-4111-8111-111111111111'

// O serviço é simulado: aqui se testa a camada HTTP (papéis e validação).
const service = {
  consultar: vi.fn(async () => ({ avaliadores: [], podeDecidir: false })),
  decidir: vi.fn(async () => ({ resultado: 'SELECIONADA' })),
  publicar: vi.fn(async () => undefined),
  resultadoPublicado: vi.fn(async () => ({ resultado: 'SELECIONADA', pontuacaoTotal: 4 })),
}

@Module({
  imports: [CommonModule, JwtModule.register({ secret: 'segredo-de-teste' })],
  controllers: [ResultadoController],
  providers: [
    AuthService,
    VerificadorDeSenha,
    JwtAuthGuard,
    RolesGuard,
    { provide: UsersService, useValue: usuariosDaSessao },
    { provide: ResultadoService, useValue: service },
  ],
})
class ResultadoTestModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(cookieParser()).forRoutes('*')
  }
}

describe('Rotas da consolidação e da decisão (sem banco)', () => {
  let app: INestApplication
  let cookies: Record<'empreendedor' | 'gestor' | 'avaliador', string>
  const http = () => request(app.getHttpServer())
  const consolidacao = `/propostas/${ID}/consolidacao`
  const decisao = `/propostas/${ID}/decisao`

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [ResultadoTestModule] }).compile()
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

  it('só o gestor publica e só o empreendedor consulta o resultado público', async () => {
    const resultado = `/propostas/${ID}/resultado`
    await http().post(`${resultado}/publicacao`).set('Cookie', cookies.empreendedor).expect(403)
    await http().get(resultado).set('Cookie', cookies.avaliador).expect(403)
    await http().post(`${resultado}/publicacao`).set('Cookie', cookies.gestor).expect(204)
    expect(service.publicar).toHaveBeenCalledWith(ID, expect.objectContaining({ role: 'GESTOR' }))
    await http().get(resultado).set('Cookie', cookies.empreendedor).expect(200, { resultado: 'SELECIONADA', pontuacaoTotal: 4 })
    expect(service.resultadoPublicado).toHaveBeenCalledWith(ID, expect.objectContaining({ id: 'u-EMPREENDEDOR' }))
  })

  it('sem login responde 401', async () => {
    await http().get(consolidacao).expect(401)
    await http().post(decisao).send({ decisao: 'SELECIONADA' }).expect(401)
    await http().get(consolidacao).set('Cookie', 'access_token=invalido').expect(401)
  })

  it('empreendedor e avaliador não consultam a consolidação nem registram decisão', async () => {
    for (const cookie of [cookies.empreendedor, cookies.avaliador]) {
      await http().get(consolidacao).set('Cookie', cookie).expect(403)
      await http().post(decisao).set('Cookie', cookie).send({ decisao: 'SELECIONADA' }).expect(403)
    }
    expect(service.consultar).not.toHaveBeenCalled()
    expect(service.decidir).not.toHaveBeenCalled()
  })

  it('gestor consulta e decide em nome da própria sessão', async () => {
    await http().get(consolidacao).set('Cookie', cookies.gestor).expect(200)
    expect(service.consultar).toHaveBeenCalledWith(ID)

    const corpo = { decisao: 'NAO_SELECIONADA', justificativa: 'Mercado restrito.' }
    await http().post(decisao).set('Cookie', cookies.gestor).send(corpo).expect(201)
    expect(service.decidir).toHaveBeenCalledWith(ID, corpo, expect.objectContaining({ id: 'u-GESTOR', role: 'GESTOR' }))
  })

  it.each([
    ['decisão ausente', { justificativa: 'x' }],
    ['decisão desconhecida', { decisao: 'APROVADA' }],
    ['decisão em minúsculas', { decisao: 'selecionada' }],
    ['decisão em lista', { decisao: ['SELECIONADA'] }],
    ['justificativa que não é texto', { decisao: 'SELECIONADA', justificativa: { texto: 'x' } }],
    ['justificativa longa demais', { decisao: 'NAO_SELECIONADA', justificativa: 'x'.repeat(5001) }],
    ['pontuação informada no corpo', { decisao: 'SELECIONADA', pontuacaoTotal: 5 }],
    ['mínimos informados no corpo', { decisao: 'SELECIONADA', atendeMinimos: true }],
    ['autor informado no corpo', { decisao: 'SELECIONADA', decididoPor: ID }],
    ['avaliações informadas no corpo', { decisao: 'SELECIONADA', avaliacoesUtilizadas: [ID] }],
  ])('recusa %s com 400', async (_caso, invalido) => {
    await http().post(decisao).set('Cookie', cookies.gestor).send(invalido).expect(400)
    expect(service.decidir).not.toHaveBeenCalled()
  })

  it('id que não é UUID e requisição sem corpo respondem 400', async () => {
    await http().get('/propostas/abc/consolidacao').set('Cookie', cookies.gestor).expect(400)
    await http().post('/propostas/abc/decisao').set('Cookie', cookies.gestor).send({ decisao: 'SELECIONADA' }).expect(400)
    await http().post(decisao).set('Cookie', cookies.gestor).expect(400)
    expect(service.decidir).not.toHaveBeenCalled()
  })

  it('não há rota para alterar nem apagar a decisão', async () => {
    await http().put(decisao).set('Cookie', cookies.gestor).send({ decisao: 'SELECIONADA' }).expect(404)
    await http().patch(decisao).set('Cookie', cookies.gestor).send({ decisao: 'SELECIONADA' }).expect(404)
    await http().delete(decisao).set('Cookie', cookies.gestor).expect(404)
    await http().get(decisao).set('Cookie', cookies.gestor).expect(404)
  })
})
