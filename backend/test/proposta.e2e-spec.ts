import {
  ForbiddenException,
  INestApplication,
  MiddlewareConsumer,
  Module,
  NestModule,
} from '@nestjs/common'
import { JwtModule, JwtService } from '@nestjs/jwt'
import { Test } from '@nestjs/testing'
import cookieParser from 'cookie-parser'
import { Readable } from 'node:stream'
import request from 'supertest'
import { AuthService } from '../src/auth/auth.service'
import { VerificadorDeSenha } from '../src/auth/verificador-de-senha.service'
import { JwtAuthGuard } from '../src/auth/jwt-auth.guard'
import { RolesGuard } from '../src/auth/roles.guard'
import { CommonModule } from '../src/common/common.module'
import { TipoUsuario } from '../src/database/enums'
import { TAMANHO_MAXIMO_BYTES } from '../src/proposta/documentos'
import { PropostaController } from '../src/proposta/proposta.controller'
import { PropostaService } from '../src/proposta/proposta.service'
import { UsersService } from '../src/users/users.service'
import { cookieDe, usuariosDaSessao } from './sessao-de-teste'

const ID = '11111111-1111-4111-8111-111111111111'
const DOC = '22222222-2222-4222-8222-222222222222'

// O serviço é simulado: aqui se testa a camada HTTP (papéis, validação dos
// dados de entrada, recebimento do arquivo e cabeçalhos do download).
const service = {
  cadastroDoEmpreendedor: vi.fn(async () => null),
  criar: vi.fn(async () => ({ id: ID })),
  listarDoUsuario: vi.fn(async () => []),
  listarParaGestao: vi.fn(async () => ({ itens: [], total: 0, pagina: 1, porPagina: 20 })),
  buscar: vi.fn(async () => ({ id: ID })),
  atualizar: vi.fn(async () => ({ id: ID })),
  anexar: vi.fn(async () => ({ id: DOC })),
  baixar: vi.fn(async () => ({
    documento: { nomeArquivo: 'plano de negócio.pdf', mimeType: 'application/pdf', tamanhoBytes: 4 },
    conteudo: Readable.from([Buffer.from('%PDF')]),
  })),
  submeter: vi.fn(async () => ({ id: ID, status: 'SUBMETIDO' })),
}

@Module({
  imports: [CommonModule, JwtModule.register({ secret: 'segredo-de-teste' })],
  controllers: [PropostaController],
  providers: [
    AuthService,
    VerificadorDeSenha,
    JwtAuthGuard,
    RolesGuard,
    { provide: UsersService, useValue: usuariosDaSessao },
    { provide: PropostaService, useValue: service },
  ],
})
class PropostaTestModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(cookieParser()).forRoutes('*')
  }
}

describe('Rotas da proposta (sem banco)', () => {
  let app: INestApplication
  let cookies: Record<'empreendedor' | 'gestor' | 'avaliador', string>

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [PropostaTestModule],
    }).compile()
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

  const http = () => request(app.getHttpServer())
  const empreendedor = expect.objectContaining({ id: 'u-EMPREENDEDOR', role: 'EMPREENDEDOR' })

  it('todas as rotas exigem login', async () => {
    await http().get('/propostas/minhas').expect(401)
    await http().post('/propostas').send({ manifestacaoId: ID }).expect(401)
    await http().get(`/propostas/${ID}`).expect(401)
    await http().post(`/propostas/${ID}/submissao`).expect(401)
    await http().get(`/propostas/${ID}/documentos/${DOC}`).expect(401)
  })

  it('só o empreendedor cria, salva, anexa e submete', async () => {
    for (const cookie of [cookies.gestor, cookies.avaliador]) {
      await http().post('/propostas').set('Cookie', cookie).send({ manifestacaoId: ID }).expect(403)
      await http().patch(`/propostas/${ID}`).set('Cookie', cookie).send({ titulo: 'X' }).expect(403)
      await http().post(`/propostas/${ID}/submissao`).set('Cookie', cookie).expect(403)
      await http().get('/propostas/minhas').set('Cookie', cookie).expect(403)
    }
    expect(service.criar).not.toHaveBeenCalled()
    expect(service.atualizar).not.toHaveBeenCalled()
    expect(service.submeter).not.toHaveBeenCalled()
  })

  it('o formulário do plano de negócio é entregue a qualquer usuário autenticado', async () => {
    await http().get('/propostas/formulario').expect(401)
    for (const cookie of Object.values(cookies)) {
      const resposta = await http().get('/propostas/formulario').set('Cookie', cookie).expect(200)
      expect(resposta.body.map((secao: { titulo: string }) => secao.titulo)).toEqual([
        'Contato',
        'O Negócio',
        'Análise de Mercado',
        'Produto ou Serviço',
        'Gestão de Pessoas',
        'Plano Financeiro',
      ])
    }
    expect(service.buscar).not.toHaveBeenCalled()
  })

  it('painel: só o gestor lista as propostas', async () => {
    await http().get('/propostas').expect(401)
    await http().get('/propostas').set('Cookie', cookies.empreendedor).expect(403)
    await http().get('/propostas').set('Cookie', cookies.avaliador).expect(403)
    expect(service.listarParaGestao).not.toHaveBeenCalled()

    const resposta = await http().get('/propostas').set('Cookie', cookies.gestor).expect(200)
    expect(resposta.body).toEqual({ itens: [], total: 0, pagina: 1, porPagina: 20 })
    expect(service.listarParaGestao).toHaveBeenCalledWith(1, 20)
  })

  it('painel: repassa a paginação e recusa valor que não é número', async () => {
    await http().get('/propostas?pagina=3&porPagina=50').set('Cookie', cookies.gestor).expect(200)
    expect(service.listarParaGestao).toHaveBeenLastCalledWith(3, 50)

    for (const consulta of ['pagina=abc', 'porPagina=1.5', 'pagina=1;DROP', 'pagina=1&pagina=2']) {
      await http().get('/propostas?' + consulta).set('Cookie', cookies.gestor).expect(400)
    }
    expect(service.listarParaGestao).toHaveBeenCalledTimes(1)
  })

  it('gestor e avaliador chegam à consulta; o serviço decide pela designação', async () => {
    await http().get(`/propostas/${ID}`).set('Cookie', cookies.gestor).expect(200)
    await http().get(`/propostas/${ID}`).set('Cookie', cookies.avaliador).expect(200)
    expect(service.buscar).toHaveBeenLastCalledWith(ID, expect.objectContaining({ role: 'AVALIADOR' }))

    // Sem designação, o serviço responde 403 e nada da proposta vai no corpo.
    service.buscar.mockRejectedValueOnce(new ForbiddenException('Você não tem designação válida para esta proposta.'))
    const negado = await http().get(`/propostas/${ID}`).set('Cookie', cookies.avaliador).expect(403)
    expect(Object.keys(negado.body).sort()).toEqual(['error', 'message', 'path', 'statusCode', 'timestamp'])

    service.baixar.mockRejectedValueOnce(new ForbiddenException('Você não tem designação válida para esta proposta.'))
    await http().get(`/propostas/${ID}/documentos/${DOC}`).set('Cookie', cookies.avaliador).expect(403)
  })

  it('POST /propostas valida a manifestação e repassa o usuário da sessão', async () => {
    const semId = await http()
      .post('/propostas')
      .set('Cookie', cookies.empreendedor)
      .send({ manifestacaoId: 'abc' })
      .expect(400)
    expect(semId.body.message).toEqual(['Manifestação inválida.'])

    await http()
      .post('/propostas')
      .set('Cookie', cookies.empreendedor)
      .send({ manifestacaoId: ID, cpfCnpj: '529.982.247-25' })
      .expect(201)
    expect(service.criar).toHaveBeenCalledWith(
      { manifestacaoId: ID, cpfCnpj: '529.982.247-25' },
      empreendedor,
    )
  })

  it('PATCH aceita rascunho parcial e recusa campo desconhecido ou valor inválido', async () => {
    const salvar = (corpo: object) =>
      http().patch(`/propostas/${ID}`).set('Cookie', cookies.empreendedor).send(corpo)

    await salvar({ resumoExecutivo: null }).expect(200)
    await salvar({}).expect(200)
    await salvar({ respostas: { canais: 'Venda direta', concorrentes: null } }).expect(200)
    await salvar({ respostas: 'texto' }).expect(400)
    await salvar({ respostas: ['a'] }).expect(400)
    await salvar({ status: 'RESULTADO_PUBLICADO' }).expect(400)
    await salvar({ potencialPoluidor: 'ENORME' }).expect(400)
    await salvar({ titulo: 'a'.repeat(256) }).expect(400)
    expect(service.atualizar).toHaveBeenCalledTimes(3)
  })

  it('id que não é UUID é recusado antes de chegar ao serviço', async () => {
    await http().get('/propostas/123').set('Cookie', cookies.empreendedor).expect(400)
    expect(service.buscar).not.toHaveBeenCalled()
  })

  it('anexo: entrega o arquivo e o tipo ao serviço', async () => {
    await http()
      .post(`/propostas/${ID}/documentos`)
      .set('Cookie', cookies.empreendedor)
      .field('tipoDocumento', 'PLANO_DE_NEGOCIO')
      .attach('arquivo', Buffer.from('%PDF-1.4'), 'plano.pdf')
      .expect(201)

    expect(service.anexar).toHaveBeenCalledWith(
      ID,
      'PLANO_DE_NEGOCIO',
      expect.objectContaining({ originalname: 'plano.pdf', size: 8, buffer: Buffer.from('%PDF-1.4') }),
      empreendedor,
    )
  })

  it('anexo: recusa tipo inválido e arquivo acima de 10 MB', async () => {
    await http()
      .post(`/propostas/${ID}/documentos`)
      .set('Cookie', cookies.empreendedor)
      .field('tipoDocumento', 'CONTRATO')
      .attach('arquivo', Buffer.from('%PDF-1.4'), 'plano.pdf')
      .expect(400)

    await http()
      .post(`/propostas/${ID}/documentos`)
      .set('Cookie', cookies.empreendedor)
      .field('tipoDocumento', 'OUTRO')
      .attach('arquivo', Buffer.alloc(TAMANHO_MAXIMO_BYTES + 1), 'grande.pdf')
      .expect(413)
    expect(service.anexar).not.toHaveBeenCalled()
  })

  it('download: força o salvamento do arquivo, com o nome original', async () => {
    const response = await http()
      .get(`/propostas/${ID}/documentos/${DOC}`)
      .set('Cookie', cookies.gestor)
      .expect(200)

    expect(response.headers['content-type']).toBe('application/pdf')
    expect(response.headers['x-content-type-options']).toBe('nosniff')
    expect(response.headers['content-disposition']).toBe(
      "attachment; filename*=UTF-8''plano%20de%20neg%C3%B3cio.pdf",
    )
    expect(response.body.toString()).toBe('%PDF')
  })

  it('submissão responde 200 com a proposta enviada', async () => {
    const response = await http()
      .post(`/propostas/${ID}/submissao`)
      .set('Cookie', cookies.empreendedor)
      .expect(200)
    expect(response.body.status).toBe('SUBMETIDO')
    expect(service.submeter).toHaveBeenCalledWith(ID, empreendedor)
  })
})
