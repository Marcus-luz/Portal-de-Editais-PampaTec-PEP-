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
import { PendenciasController, TriagemController } from '../src/triagem/triagem.controller'
import { TriagemService } from '../src/triagem/triagem.service'
import { UsersService } from '../src/users/users.service'
import { cookieDe, usuariosDaSessao } from './sessao-de-teste'

const ID = '11111111-1111-4111-8111-111111111111'

// O serviço é simulado: aqui se testa a camada HTTP (papéis e validação).
const service = {
  consultar: vi.fn(async () => ({ baseTecnologica: 'IoT', triagens: [] })),
  iniciar: vi.fn(async () => ({ id: ID, statusAnterior: 'SUBMETIDO', status: 'EM_TRIAGEM' })),
  registrar: vi.fn(async () => ({ id: 't-1', decisao: 'APROVADA' })),
  pendencias: vi.fn(async () => []),
}

@Module({
  imports: [CommonModule, JwtModule.register({ secret: 'segredo-de-teste' })],
  controllers: [TriagemController, PendenciasController],
  providers: [
    AuthService,
    VerificadorDeSenha,
    JwtAuthGuard,
    RolesGuard,
    { provide: UsersService, useValue: usuariosDaSessao },
    { provide: TriagemService, useValue: service },
  ],
})
class TriagemTestModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(cookieParser()).forRoutes('*')
  }
}

describe('Rotas da triagem (sem banco)', () => {
  let app: INestApplication
  let cookies: Record<'empreendedor' | 'gestor' | 'avaliador', string>
  const http = () => request(app.getHttpServer())
  const rota = `/propostas/${ID}/triagem`
  const decisao = { decisao: 'APROVADA', elegivelBaseTecnologica: true }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [TriagemTestModule] }).compile()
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
    await http().get(rota).expect(401)
    await http().post(`${rota}/inicio`).expect(401)
    await http().post(rota).send(decisao).expect(401)
  })

  it('empreendedor e avaliador não consultam, não iniciam e não decidem', async () => {
    for (const cookie of [cookies.empreendedor, cookies.avaliador]) {
      await http().get(rota).set('Cookie', cookie).expect(403)
      await http().post(`${rota}/inicio`).set('Cookie', cookie).expect(403)
      await http().post(rota).set('Cookie', cookie).send(decisao).expect(403)
    }
    expect(service.consultar).not.toHaveBeenCalled()
    expect(service.iniciar).not.toHaveBeenCalled()
    expect(service.registrar).not.toHaveBeenCalled()
  })

  it('gestor consulta, inicia e registra a decisão em seu nome', async () => {
    const gestor = expect.objectContaining({ id: 'u-GESTOR', role: 'GESTOR' })
    await http().get(rota).set('Cookie', cookies.gestor).expect(200)
    expect(service.consultar).toHaveBeenCalledWith(ID)

    await http().post(`${rota}/inicio`).set('Cookie', cookies.gestor).expect(200)
    expect(service.iniciar).toHaveBeenCalledWith(ID, gestor)

    await http()
      .post(rota)
      .set('Cookie', cookies.gestor)
      .send({ decisao: 'REPROVADA', elegivelBaseTecnologica: false, justificativa: 'Não é de base tecnológica.' })
      .expect(201)
    expect(service.registrar).toHaveBeenCalledWith(
      ID,
      { decisao: 'REPROVADA', elegivelBaseTecnologica: false, justificativa: 'Não é de base tecnológica.' },
      gestor,
    )
  })

  it.each([
    ['sem decisão', { elegivelBaseTecnologica: true }],
    ['decisão desconhecida', { decisao: 'EM_AVALIACAO', elegivelBaseTecnologica: true }],
    ['decisão em minúsculas', { decisao: 'aprovada', elegivelBaseTecnologica: true }],
    ['sem elegibilidade', { decisao: 'APROVADA' }],
    ['elegibilidade em texto', { decisao: 'APROVADA', elegivelBaseTecnologica: 'true' }],
    ['justificativa que não é texto', { ...decisao, justificativa: { a: 1 } }],
    ['justificativa acima do limite', { ...decisao, justificativa: 'a'.repeat(5001) }],
    ['gestor informado no corpo', { ...decisao, gestorId: ID }],
    ['pendências que não são lista', { ...decisao, pendencias: 'texto' }],
    ['mais de 30 pendências', { ...decisao, pendencias: Array.from({ length: 31 }, () => ({ campo: 'titulo', descricao: 'x' })) }],
    ['status informado no corpo', { ...decisao, status: 'RESULTADO_PUBLICADO' }],
  ])('recusa %s com 400', async (_caso, corpo) => {
    await http().post(rota).set('Cookie', cookies.gestor).send(corpo).expect(400)
    expect(service.registrar).not.toHaveBeenCalled()
  })

  it('pendências: o dono e o gestor consultam; avaliador e anônimo não', async () => {
    const rotaDasPendencias = `/propostas/${ID}/pendencias`
    await http().get(rotaDasPendencias).expect(401)
    await http().get(rotaDasPendencias).set('Cookie', cookies.avaliador).expect(403)
    expect(service.pendencias).not.toHaveBeenCalled()

    await http().get(rotaDasPendencias).set('Cookie', cookies.empreendedor).expect(200)
    expect(service.pendencias).toHaveBeenLastCalledWith(ID, expect.objectContaining({ role: 'EMPREENDEDOR' }))
    await http().get(rotaDasPendencias).set('Cookie', cookies.gestor).expect(200)
    await http().get('/propostas/abc/pendencias').set('Cookie', cookies.gestor).expect(400)
  })

  it('a decisão repassa as pendências ao serviço', async () => {
    const corpo = {
      decisao: 'AJUSTE_SOLICITADO',
      elegivelBaseTecnologica: true,
      justificativa: 'Ver pendências.',
      pendencias: [{ tipoDocumento: 'DOCUMENTO_PESSOAL', descricao: 'Ilegível.' }],
    }
    await http().post(rota).set('Cookie', cookies.gestor).send(corpo).expect(201)
    expect(service.registrar).toHaveBeenCalledWith(ID, corpo, expect.objectContaining({ role: 'GESTOR' }))
  })

  it('id que não é UUID e requisição sem corpo respondem 400', async () => {
    await http().post('/propostas/abc/triagem').set('Cookie', cookies.gestor).send(decisao).expect(400)
    await http().get('/propostas/abc/triagem').set('Cookie', cookies.gestor).expect(400)
    await http().post(rota).set('Cookie', cookies.gestor).expect(400)
    expect(service.registrar).not.toHaveBeenCalled()
  })
})
