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
import { ManifestacaoController } from '../src/manifestacao/manifestacao.controller'
import { ManifestacaoService } from '../src/manifestacao/manifestacao.service'
import { UsersService } from '../src/users/users.service'
import { cookieDe, usuariosDaSessao } from './sessao-de-teste'

const EDITAL = '11111111-1111-4111-8111-111111111111'
const service = {
  criar: vi.fn(async () => ({ id: 'm1' })),
  listarDoUsuario: vi.fn(async () => []),
  listarEditais: vi.fn(async () => []),
}

@Module({
  imports: [CommonModule, JwtModule.register({ secret: 'segredo-de-teste' })],
  controllers: [ManifestacaoController],
  providers: [
    AuthService,
    VerificadorDeSenha,
    JwtAuthGuard,
    RolesGuard,
    { provide: UsersService, useValue: usuariosDaSessao },
    { provide: ManifestacaoService, useValue: service },
  ],
})
class ManifestacaoTestModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(cookieParser()).forRoutes('*')
  }
}

describe('Rotas da manifestação (sem banco)', () => {
  let app: INestApplication
  let empreendedor: string
  let gestor: string

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [ManifestacaoTestModule] }).compile()
    app = moduleRef.createNestApplication({ logger: false })
    await app.init()
    const jwt = moduleRef.get(JwtService)
    empreendedor = cookieDe(jwt, TipoUsuario.EMPREENDEDOR, 'u-1')
    gestor = cookieDe(jwt, TipoUsuario.GESTOR)
  })

  afterAll(async () => {
    await app.close()
  })

  beforeEach(() => vi.clearAllMocks())

  const valida = {
    nomeEmpreendedor: 'Ana',
    tituloProposta: 'Irrigação inteligente',
    baseTecnologica: 'Sensores IoT',
    editalId: EDITAL,
  }
  const registrar = (corpo: object, cookie = empreendedor) =>
    request(app.getHttpServer()).post('/manifestacoes').set('Cookie', cookie).send(corpo)

  it('exige login de empreendedor', async () => {
    await request(app.getHttpServer()).post('/manifestacoes').send(valida).expect(401)
    await registrar(valida, gestor).expect(403)
    await request(app.getHttpServer()).get('/manifestacoes/minhas').expect(401)
    expect(service.criar).not.toHaveBeenCalled()
  })

  it('registra em nome do usuário da sessão', async () => {
    await registrar(valida).expect(201)
    expect(service.criar).toHaveBeenCalledWith(valida, 'u-1')
  })

  it.each([
    ['nomeEmpreendedor', 'Nome do empreendedor é obrigatório.'],
    ['tituloProposta', 'Título da proposta é obrigatório.'],
    ['baseTecnologica', 'Base tecnológica é obrigatória.'],
  ])('recusa %s só com espaços', async (campo, mensagem) => {
    const response = await registrar({ ...valida, [campo]: ' \t\n ' }).expect(400)
    expect(response.body.message).toEqual([mensagem])
    expect(service.criar).not.toHaveBeenCalled()
  })

  it('recusa dono ou status informados no corpo, edital inválido e texto acima do limite', async () => {
    await registrar({ ...valida, usuarioId: EDITAL }).expect(400)
    await registrar({ ...valida, status: 'RESULTADO_PUBLICADO' }).expect(400)
    await registrar({ ...valida, editalId: "1' OR '1'='1" }).expect(400)
    await registrar({ ...valida, tituloProposta: 'a'.repeat(256) }).expect(400)
    await registrar({ ...valida, baseTecnologica: 'a'.repeat(5001) }).expect(400)
    expect(service.criar).not.toHaveBeenCalled()
  })

  it('a lista de editais é pública', async () => {
    await request(app.getHttpServer()).get('/editais').expect(200)
  })
})
