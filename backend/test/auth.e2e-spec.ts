import {
  Controller,
  Get,
  INestApplication,
  MiddlewareConsumer,
  Module,
  NestModule,
  UseGuards,
} from '@nestjs/common'
import { JwtModule, JwtService } from '@nestjs/jwt'
import { Test } from '@nestjs/testing'
import { hashSync } from 'bcryptjs'
import cookieParser from 'cookie-parser'
import request from 'supertest'
import { AuthController } from '../src/auth/auth.controller'
import { AuthService } from '../src/auth/auth.service'
import { VerificadorDeSenha } from '../src/auth/verificador-de-senha.service'
import { GoogleAuthService } from '../src/auth/google-auth.service'
import { JwtAuthGuard } from '../src/auth/jwt-auth.guard'
import { LoginAttemptsService, MAX_FALHAS_POR_CONTA } from '../src/auth/login-attempts.service'
import { Roles } from '../src/auth/roles.decorator'
import { RolesGuard } from '../src/auth/roles.guard'
import { CommonModule } from '../src/common/common.module'
import { TipoUsuario } from '../src/database/enums'
import { UsersService } from '../src/users/users.service'

const SENHA = 'senha-de-teste'
const SEGREDO = 'segredo-de-teste'

// Usuários em memória no lugar da tabela `usuario`.
const usuarios = [
  { id: 'u-gestor', nome: 'Gestora', email: 'gestor@exemplo.com', tipoUsuario: TipoUsuario.GESTOR, senhaHash: hashSync(SENHA, 4), ativo: true },
  { id: 'u-emp', nome: 'Empreendedor', email: 'emp@exemplo.com', tipoUsuario: TipoUsuario.EMPREENDEDOR, senhaHash: hashSync(SENHA, 4), ativo: true },
  { id: 'u-google', nome: 'Só Google', email: 'google@exemplo.com', tipoUsuario: TipoUsuario.EMPREENDEDOR, senhaHash: null, ativo: true },
  { id: 'u-aval', nome: 'Avaliadora', email: 'aval@exemplo.com', tipoUsuario: TipoUsuario.AVALIADOR, senhaHash: hashSync(SENHA, 4), ativo: true },
]
const porId = (id: string) => {
  const usuario = usuarios.find((u) => u.id === id)
  if (!usuario) throw new Error(`usuário de teste desconhecido: ${id}`)
  return usuario
}

// Rotas usadas apenas neste teste, para exercitar o guard de papéis.
@Controller('restrito')
@UseGuards(JwtAuthGuard, RolesGuard)
class RestritoController {
  @Get('gestor')
  @Roles(TipoUsuario.GESTOR)
  gestor() {
    return { ok: true }
  }

  @Get('avaliador')
  @Roles(TipoUsuario.AVALIADOR)
  avaliador() {
    return { ok: true }
  }

  @Get('empreendedor')
  @Roles(TipoUsuario.EMPREENDEDOR)
  empreendedor() {
    return { ok: true }
  }

  @Get('qualquer')
  qualquer() {
    return { ok: true }
  }
}

@Module({
  imports: [CommonModule, JwtModule.register({ secret: SEGREDO })],
  controllers: [AuthController, RestritoController],
  providers: [
    AuthService,
    VerificadorDeSenha,
    JwtAuthGuard,
    RolesGuard,
    LoginAttemptsService,
    {
      // Como na API sem as credenciais GOOGLE_* configuradas.
      provide: GoogleAuthService,
      useValue: {
        createAuthorizationRequest: () => {
          throw new Error('GOOGLE_CLIENT_ID is required for Google authentication')
        },
      },
    },
    {
      provide: UsersService,
      useValue: {
        findActiveByEmail: async (email: string) =>
          usuarios.find((u) => u.ativo && u.email === email.trim().toLowerCase()) ?? null,
        findActiveById: async (id: string) => usuarios.find((u) => u.ativo && u.id === id) ?? null,
      },
    },
  ],
})
class AuthTestModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(cookieParser()).forRoutes('*')
  }
}

describe('Autenticação e papéis (sem banco)', () => {
  let app: INestApplication
  let jwt: JwtService

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AuthTestModule],
    }).compile()
    app = moduleRef.createNestApplication({ logger: false })
    await app.init()
    jwt = moduleRef.get(JwtService)
  })

  afterAll(async () => {
    await app.close()
  })

  async function entrar(email: string): Promise<string[]> {
    const response = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email, password: SENHA })
      .expect(200)
    return response.get('Set-Cookie') ?? []
  }

  it('login válido devolve o usuário com papel e grava cookie HttpOnly', async () => {
    const response = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'gestor@exemplo.com', password: SENHA })
      .expect(200)

    expect(response.body).toEqual({
      user: { id: 'u-gestor', email: 'gestor@exemplo.com', name: 'Gestora', role: 'GESTOR' },
    })
    const cookie = (response.get('Set-Cookie') ?? []).join(';')
    expect(cookie).toContain('access_token=')
    expect(cookie).toContain('HttpOnly')
  })

  it('senha errada e e-mail desconhecido recebem o mesmo 401', async () => {
    for (const email of ['gestor@exemplo.com', 'ninguem@exemplo.com']) {
      const response = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email, password: 'senha-errada' })
        .expect(401)
      expect(response.body.message).toBe('E-mail ou senha inválidos.')
    }
  })

  it('conta sem senha (criada pelo Google) não entra por senha', async () => {
    await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'google@exemplo.com', password: SENHA })
      .expect(401)
  })

  it('GET /auth/me devolve o usuário da sessão, com papel', async () => {
    const cookie = await entrar('emp@exemplo.com')
    const response = await request(app.getHttpServer())
      .get('/auth/me')
      .set('Cookie', cookie)
      .expect(200)
    expect(response.body.user).toEqual({
      id: 'u-emp',
      email: 'emp@exemplo.com',
      name: 'Empreendedor',
      role: 'EMPREENDEDOR',
    })
  })

  it('rota protegida sem cookie responde 401', async () => {
    const response = await request(app.getHttpServer()).get('/restrito/gestor').expect(401)
    expect(response.body.message).toBe('Autenticação necessária.')
  })

  it('token adulterado ou sem papel responde 401', async () => {
    const semPapel = await jwt.signAsync({ sub: 'x', email: 'x@exemplo.com', name: 'X' })
    for (const token of ['token-invalido', semPapel]) {
      const response = await request(app.getHttpServer())
        .get('/auth/me')
        .set('Cookie', [`access_token=${token}`])
        .expect(401)
      expect(response.body.message).toBe('Sessão inválida ou expirada.')
    }
  })

  it('token expirado responde 401', async () => {
    const expirado = await jwt.signAsync(
      { sub: 'u-gestor', email: 'gestor@exemplo.com', name: 'Gestora', role: 'GESTOR' },
      { expiresIn: -10 },
    )
    await request(app.getHttpServer())
      .get('/auth/me')
      .set('Cookie', [`access_token=${expirado}`])
      .expect(401)
  })

  it('gestor acessa rota restrita a GESTOR', async () => {
    const cookie = await entrar('gestor@exemplo.com')
    await request(app.getHttpServer()).get('/restrito/gestor').set('Cookie', cookie).expect(200)
  })

  it('empreendedor recebe 403 em rota restrita a GESTOR', async () => {
    const cookie = await entrar('emp@exemplo.com')
    const response = await request(app.getHttpServer())
      .get('/restrito/gestor')
      .set('Cookie', cookie)
      .expect(403)
    expect(response.body).toMatchObject({
      statusCode: 403,
      message: 'Acesso não permitido para o seu perfil.',
      error: 'Forbidden',
      path: '/restrito/gestor',
    })
  })

  it('rota sem @Roles aceita qualquer usuário autenticado', async () => {
    const cookie = await entrar('emp@exemplo.com')
    await request(app.getHttpServer()).get('/restrito/qualquer').set('Cookie', cookie).expect(200)
  })

  describe('papéis e permissões (#22)', () => {
    const http = () => request(app.getHttpServer())
    /** Sessão emitida para o usuário como ele está agora. */
    const sessao = (id: string) => {
      const u = porId(id)
      return [`access_token=${jwt.sign({ sub: u.id, email: u.email, name: u.nome, role: u.tipoUsuario })}`]
    }
    const original = usuarios.map((u) => ({ ...u }))
    afterEach(() => usuarios.forEach((u, i) => Object.assign(u, original[i])))

    it('cada perfil acessa o que é seu e recebe 403 no que é dos outros', async () => {
      const permitido: Record<string, string> = { 'u-emp': 'empreendedor', 'u-gestor': 'gestor', 'u-aval': 'avaliador' }
      for (const [id, propria] of Object.entries(permitido)) {
        for (const rota of ['empreendedor', 'gestor', 'avaliador']) {
          await http().get(`/restrito/${rota}`).set('Cookie', sessao(id)).expect(rota === propria ? 200 : 403)
        }
        await http().get('/restrito/qualquer').set('Cookie', sessao(id)).expect(200)
      }
    })

    it('sem autenticação é 401; autenticado sem o papel é 403', async () => {
      for (const rota of ['empreendedor', 'gestor', 'avaliador', 'qualquer']) {
        await http().get(`/restrito/${rota}`).expect(401)
      }
      await http().get('/restrito/gestor').set('Cookie', sessao('u-aval')).expect(403)
    })

    it('o login não aceita papel escolhido por quem entra', async () => {
      for (const extra of [{ role: 'GESTOR' }, { tipoUsuario: 'GESTOR' }, { papel: 'AVALIADOR' }]) {
        const resposta = await http().post('/auth/login').send({ email: 'emp@exemplo.com', password: SENHA, ...extra }).expect(400)
        expect(resposta.get('Set-Cookie')).toBeUndefined()
      }
      expect(porId('u-emp').tipoUsuario).toBe(TipoUsuario.EMPREENDEDOR)
    })

    it('papel escrito no token não vale: quem decide é o cadastro', async () => {
      const u = porId('u-emp')
      // Token com assinatura válida, mas dizendo que o empreendedor é gestor.
      const inflado = [`access_token=${jwt.sign({ sub: u.id, email: u.email, name: u.nome, role: 'GESTOR' })}`]
      await http().get('/restrito/gestor').set('Cookie', inflado).expect(403)
      const eu = await http().get('/auth/me').set('Cookie', inflado).expect(200)
      expect(eu.body.user.role).toBe('EMPREENDEDOR')

      // Token assinado com outro segredo nem chega à consulta do papel.
      const forjado = new JwtService({ secret: 'outro-segredo' }).sign({ sub: 'u-gestor', email: 'gestor@exemplo.com', name: 'Gestora', role: 'GESTOR' })
      await http().get('/restrito/gestor').set('Cookie', [`access_token=${forjado}`]).expect(401)
    })

    it('não existe rota para o usuário alterar o próprio papel', async () => {
      const cookie = sessao('u-emp')
      for (const [metodo, rota] of [['patch', '/auth/me'], ['put', '/auth/me'], ['post', '/auth/me'], ['patch', '/usuarios/u-emp'], ['post', '/usuarios']] as const) {
        await http()[metodo](rota).set('Cookie', cookie).send({ tipoUsuario: 'GESTOR', role: 'GESTOR' }).expect(404)
      }
      expect(porId('u-emp').tipoUsuario).toBe(TipoUsuario.EMPREENDEDOR)
    })

    it('promoção autorizada vale na requisição seguinte, com a mesma sessão', async () => {
      const cookie = sessao('u-emp')
      await http().get('/restrito/gestor').set('Cookie', cookie).expect(403)

      porId('u-emp').tipoUsuario = TipoUsuario.GESTOR
      await http().get('/restrito/gestor').set('Cookie', cookie).expect(200)
      await http().get('/restrito/empreendedor').set('Cookie', cookie).expect(403)
      const eu = await http().get('/auth/me').set('Cookie', cookie).expect(200)
      expect(eu.body.user).toMatchObject({ id: 'u-emp', role: 'GESTOR' })
    })

    it('papel removido deixa de valer na hora, sem esperar o token vencer', async () => {
      const cookie = sessao('u-gestor')
      await http().get('/restrito/gestor').set('Cookie', cookie).expect(200)

      porId('u-gestor').tipoUsuario = TipoUsuario.EMPREENDEDOR
      await http().get('/restrito/gestor').set('Cookie', cookie).expect(403)
      await http().get('/restrito/empreendedor').set('Cookie', cookie).expect(200)
    })

    it('usuário desativado ou removido perde a sessão', async () => {
      const cookie = sessao('u-aval')
      await http().get('/restrito/avaliador').set('Cookie', cookie).expect(200)

      porId('u-aval').ativo = false
      const resposta = await http().get('/restrito/avaliador').set('Cookie', cookie).expect(401)
      expect(resposta.body.message).toBe('Sessão inválida ou expirada.')
      await http().get('/auth/me').set('Cookie', cookie).expect(401)

      const inexistente = [`access_token=${jwt.sign({ sub: 'u-apagado', email: 'x@exemplo.com', name: 'X', role: 'GESTOR' })}`]
      await http().get('/restrito/gestor').set('Cookie', inexistente).expect(401)
    })

    it('nome e e-mail da sessão também vêm do cadastro atual', async () => {
      const cookie = sessao('u-emp')
      porId('u-emp').nome = 'Nome Corrigido'
      const eu = await http().get('/auth/me').set('Cookie', cookie).expect(200)
      expect(eu.body.user).toMatchObject({ name: 'Nome Corrigido', email: 'emp@exemplo.com' })
    })
  })

  it('bloqueia o login depois de várias senhas erradas, mesmo com a senha certa', async () => {
    const tentar = (password: string) =>
      request(app.getHttpServer()).post('/auth/login').send({ email: 'emp@exemplo.com', password })

    for (let i = 0; i < MAX_FALHAS_POR_CONTA; i++) await tentar('senha-errada').expect(401)
    const bloqueado = await tentar(SENHA).expect(429)
    expect(bloqueado.body.message).toMatch(/muitas tentativas/i)
    expect(bloqueado.get('Set-Cookie')).toBeUndefined()

    // Outra conta, do mesmo endereço, continua entrando.
    await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'gestor@exemplo.com', password: SENHA })
      .expect(200)
  })

  it('login com Google sem credenciais configuradas volta ao login com aviso, sem erro 500', async () => {
    for (const rota of ['/auth/google', '/auth/google/callback', '/auth/google/callback?code=a&code=b&state=x&state=y']) {
      const response = await request(app.getHttpServer()).get(rota).expect(302)
      expect(response.headers.location).toBe('http://localhost:4173/login?error=google_auth_failed')
    }
  })

  it('logout remove o cookie de sessão', async () => {
    const response = await request(app.getHttpServer()).post('/auth/logout').expect(204)
    expect((response.get('Set-Cookie') ?? []).join(';')).toMatch(/access_token=;/)
  })
})
