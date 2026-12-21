import { Body, Controller, Get, INestApplication, Post } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { IsString, MinLength } from 'class-validator'
import request from 'supertest'
import { CommonModule } from '../src/common/common.module'
import { HealthModule } from '../src/health/health.module'
import { HealthService } from '../src/health/health.service'

// Rotas usadas apenas neste teste, para exercitar validação e erro interno.
class ExemploDto {
  @IsString()
  @MinLength(3, { message: 'O nome deve ter pelo menos 3 caracteres.' })
  nome!: string
}

@Controller('exemplo')
class ExemploController {
  @Post()
  criar(@Body() dto: ExemploDto) {
    return { nome: dto.nome }
  }

  @Get('falha')
  falhar(): never {
    throw new Error('detalhe interno que não pode vazar')
  }
}

describe('Estrutura HTTP da API (sem banco)', () => {
  let app: INestApplication
  let databaseConnected = true

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [CommonModule, HealthModule],
      controllers: [ExemploController],
    })
      .overrideProvider(HealthService)
      .useValue({ isDatabaseConnected: async () => databaseConnected })
      .compile()

    app = moduleRef.createNestApplication({ logger: false })
    await app.init()
  })

  afterAll(async () => {
    await app.close()
  })

  function expectErrorFormat(body: Record<string, unknown>, path: string) {
    expect(body).toEqual({
      statusCode: expect.any(Number),
      message: expect.anything(),
      error: expect.any(String),
      path,
      timestamp: expect.any(String),
    })
    expect(Number.isNaN(Date.parse(body.timestamp as string))).toBe(false)
  }

  it('GET /health responde 200', async () => {
    const response = await request(app.getHttpServer()).get('/health')
    expect(response.status).toBe(200)
    expect(response.body).toEqual({ status: 'ok' })
  })

  it('GET /health/database responde 503 no formato padrão quando o banco cai', async () => {
    databaseConnected = false
    const response = await request(app.getHttpServer()).get('/health/database')
    databaseConnected = true

    expect(response.status).toBe(503)
    expectErrorFormat(response.body, '/health/database')
  })

  it('rota inexistente responde 404 no formato padrão', async () => {
    const response = await request(app.getHttpServer()).get('/nao-existe')
    expect(response.status).toBe(404)
    expectErrorFormat(response.body, '/nao-existe')
    expect(response.body.error).toBe('Not Found')
  })

  it('corpo inválido responde 400 com a lista de mensagens', async () => {
    const response = await request(app.getHttpServer())
      .post('/exemplo')
      .send({ nome: 'ab' })
    expect(response.status).toBe(400)
    expectErrorFormat(response.body, '/exemplo')
    expect(response.body.message).toEqual([
      'O nome deve ter pelo menos 3 caracteres.',
    ])
  })

  it('campo não declarado no DTO responde 400', async () => {
    const response = await request(app.getHttpServer())
      .post('/exemplo')
      .send({ nome: 'Ana Maria', admin: true })
    expect(response.status).toBe(400)
    expect(response.body.message).toEqual(['property admin should not exist'])
  })

  it('corpo válido passa pela validação', async () => {
    const response = await request(app.getHttpServer())
      .post('/exemplo')
      .send({ nome: 'Ana Maria' })
    expect(response.status).toBe(201)
    expect(response.body).toEqual({ nome: 'Ana Maria' })
  })

  it('texto com caractere nulo responde 400, e não 500 no banco', async () => {
    const response = await request(app.getHttpServer())
      .post('/exemplo')
      .send({ nome: 'Ana\u0000Maria' })
    expect(response.status).toBe(400)
    expectErrorFormat(response.body, '/exemplo')
    expect(response.body.message).toBe('O texto enviado contém um caractere inválido.')
  })

  it('texto Unicode malformado (meio par substituto) responde 400', async () => {
    for (const nome of ['Ana\ud800Maria', 'Ana\udc00Maria', '\ud83d']) {
      const response = await request(app.getHttpServer()).post('/exemplo').send({ nome })
      expect(response.status).toBe(400)
      expect(response.body.message).toBe('O texto enviado contém um caractere inválido.')
    }
    // Par completo (emoji) é texto válido.
    await request(app.getHttpServer()).post('/exemplo').send({ nome: 'Ana \ud83d\ude00' }).expect(201)
  })

  it('requisição sem corpo, ou com corpo que não é JSON, responde 400', async () => {
    const semCorpo = await request(app.getHttpServer()).post('/exemplo')
    expect(semCorpo.status).toBe(400)
    expectErrorFormat(semCorpo.body, '/exemplo')
    expect(semCorpo.body.message).toBe('Envie os dados da requisição em JSON.')

    const texto = await request(app.getHttpServer())
      .post('/exemplo')
      .set('Content-Type', 'text/plain')
      .send('nome=Ana')
    expect(texto.status).toBe(400)
  })

  it('erro inesperado responde 500 sem expor detalhes', async () => {
    const response = await request(app.getHttpServer()).get('/exemplo/falha')
    expect(response.status).toBe(500)
    expectErrorFormat(response.body, '/exemplo/falha')
    expect(response.body.message).toBe('Erro interno do servidor.')
    expect(JSON.stringify(response.body)).not.toContain('detalhe interno')
  })
})
