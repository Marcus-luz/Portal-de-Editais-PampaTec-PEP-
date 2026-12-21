import { Body, Controller, Get, Ip, Module, Post, Put } from '@nestjs/common'
import type { NestExpressApplication } from '@nestjs/platform-express'
import { Test } from '@nestjs/testing'
import { IsObject, IsOptional, IsString } from 'class-validator'
import request from 'supertest'
import { CommonModule } from '../src/common/common.module'
import { configurarAplicacao } from '../src/config/aplicacao'

const FRONT = 'http://localhost:4173'

// Rotas usadas apenas neste teste.
class TextoDto {
  @IsString()
  texto!: string

  @IsOptional()
  @IsObject()
  dados?: Record<string, unknown>
}

@Controller('exemplo')
class ExemploController {
  @Get()
  ler(@Ip() endereco: string) {
    return { endereco }
  }

  @Post()
  criar(@Body() dto: TextoDto) {
    return { texto: dto.texto }
  }

  @Put()
  alterar(@Body() dto: TextoDto) {
    return { texto: dto.texto }
  }
}

@Module({ imports: [CommonModule], controllers: [ExemploController] })
class SegurancaTestModule {}

/** Monta a aplicação como o main.ts, com as variáveis de ambiente pedidas. */
async function montar(ambiente: Record<string, string> = {}): Promise<NestExpressApplication> {
  vi.stubEnv('FRONTEND_ORIGIN', FRONT)
  for (const [nome, valor] of Object.entries(ambiente)) vi.stubEnv(nome, valor)
  const moduleRef = await Test.createTestingModule({ imports: [SegurancaTestModule] }).compile()
  const app = moduleRef.createNestApplication<NestExpressApplication>({ logger: false })
  configurarAplicacao(app)
  await app.init()
  return app
}

describe('Proteções gerais da API (sem banco)', () => {
  let app: NestExpressApplication

  afterEach(async () => {
    await app?.close()
    vi.unstubAllEnvs()
  })

  describe('cabeçalhos de segurança', () => {
    it('impedem moldura em outro site, adivinhação de tipo e cache', async () => {
      app = await montar()
      const resposta = await request(app.getHttpServer()).get('/exemplo').expect(200)

      expect(resposta.headers['x-frame-options']).toBe('DENY')
      expect(resposta.headers['content-security-policy']).toContain("frame-ancestors 'none'")
      expect(resposta.headers['x-content-type-options']).toBe('nosniff')
      expect(resposta.headers['referrer-policy']).toBe('no-referrer')
      expect(resposta.headers['cache-control']).toBe('no-store')
      expect(resposta.headers['x-powered-by']).toBeUndefined()
    })

    it('valem também nas respostas de erro', async () => {
      app = await montar()
      const resposta = await request(app.getHttpServer()).get('/nao-existe').expect(404)
      expect(resposta.headers['x-frame-options']).toBe('DENY')
      expect(resposta.headers['cache-control']).toBe('no-store')
    })

    it('HSTS só é enviado quando o sistema está publicado em HTTPS', async () => {
      app = await montar({ COOKIE_SECURE: 'false' })
      const http = await request(app.getHttpServer()).get('/exemplo')
      expect(http.headers['strict-transport-security']).toBeUndefined()
      await app.close()

      app = await montar({ COOKIE_SECURE: 'true' })
      const https = await request(app.getHttpServer()).get('/exemplo')
      expect(https.headers['strict-transport-security']).toMatch(/max-age=\d{7,}/)
    })
  })

  describe('origem das requisições', () => {
    const enviar = (cabecalhos: Record<string, string>, metodo: 'post' | 'put' = 'post') =>
      request(app.getHttpServer())[metodo]('/exemplo').set(cabecalhos).send({ texto: 'ok' })

    it('aceita escrita vinda do próprio front', async () => {
      app = await montar()
      await enviar({ Origin: FRONT }).expect(201)
      await enviar({ Origin: FRONT }, 'put').expect(200)
    })

    it.each([
      ['outro site', 'https://site-malicioso.exemplo'],
      ['outra porta do mesmo computador', 'http://localhost:5000'],
      ['o front em outro protocolo', 'https://localhost:4173'],
      ['página sem origem (moldura isolada)', 'null'],
    ])('recusa escrita vinda de %s, no formato padrão de erro', async (_caso, origem) => {
      app = await montar()
      const resposta = await enviar({ Origin: origem }).expect(403)
      expect(resposta.body).toMatchObject({
        statusCode: 403,
        message: 'Origem da requisição não autorizada.',
        path: '/exemplo',
      })
      await enviar({ Origin: origem }, 'put').expect(403)
    })

    it('recusa formulário simples de outro site, que não depende do CORS', async () => {
      app = await montar()
      await request(app.getHttpServer())
        .post('/exemplo')
        .set('Origin', 'https://site-malicioso.exemplo')
        .type('form')
        .send('texto=forjado')
        .expect(403)
    })

    it('sem Origin, vale o que o navegador informa em Sec-Fetch-Site', async () => {
      app = await montar()
      await enviar({ 'Sec-Fetch-Site': 'cross-site' }).expect(403)
      await enviar({ 'Sec-Fetch-Site': 'same-origin' }).expect(201)
    })

    it('cliente que não é navegador (sem os dois cabeçalhos) continua aceito', async () => {
      app = await montar()
      await enviar({}).expect(201)
    })

    it('leitura não é afetada', async () => {
      app = await montar()
      await request(app.getHttpServer()).get('/exemplo').set('Origin', 'https://outro.exemplo').expect(200)
    })

    it('aceita cada origem configurada, quando há mais de uma', async () => {
      app = await montar({ FRONTEND_ORIGIN: `${FRONT}, https://portal.exemplo` })
      await enviar({ Origin: 'https://portal.exemplo' }).expect(201)
      await enviar({ Origin: FRONT }).expect(201)
    })
  })

  describe('limite geral de requisições', () => {
    it('responde 429 em português ao passar do limite por minuto', async () => {
      app = await montar({ LIMITE_REQUISICOES_POR_MINUTO: '5' })
      for (let i = 0; i < 5; i++) await request(app.getHttpServer()).get('/exemplo').expect(200)

      const resposta = await request(app.getHttpServer()).get('/exemplo').expect(429)
      expect(resposta.body.message).toMatch(/Muitas requisições/)
      expect(Number(resposta.headers['retry-after'])).toBeGreaterThan(0)
    })

    it('zero desliga o limite', async () => {
      app = await montar({ LIMITE_REQUISICOES_POR_MINUTO: '0' })
      for (let i = 0; i < 20; i++) await request(app.getHttpServer()).get('/exemplo').expect(200)
    })
  })

  describe('endereço de quem acessa', () => {
    const endereco = async (encaminhado: string) =>
      (await request(app.getHttpServer()).get('/exemplo').set('X-Forwarded-For', encaminhado)).body.endereco

    it('sem proxy declarado, o cabeçalho X-Forwarded-For é ignorado', async () => {
      app = await montar({ TRUST_PROXY: '0' })
      expect(await endereco('203.0.113.9')).toMatch(/127\.0\.0\.1|::1/)
    })

    it('com um proxy, vale o endereço que o proxy acrescentou, não o forjado pelo cliente', async () => {
      app = await montar({ TRUST_PROXY: '1' })
      // O cliente mandou "1.2.3.4"; o proxy acrescentou o endereço real no fim.
      expect(await endereco('1.2.3.4, 203.0.113.9')).toBe('203.0.113.9')
    })

    it('atrás de proxy, o limite conta cada pessoa separadamente', async () => {
      app = await montar({ TRUST_PROXY: '1', LIMITE_REQUISICOES_POR_MINUTO: '3' })
      const acessar = (ip: string) =>
        request(app.getHttpServer()).get('/exemplo').set('X-Forwarded-For', ip)

      for (let i = 0; i < 3; i++) await acessar('203.0.113.1').expect(200)
      await acessar('203.0.113.1').expect(429)
      await acessar('203.0.113.2').expect(200)
    })
  })

  describe('dados de entrada', () => {
    const enviar = (corpo: string | object) =>
      request(app.getHttpServer()).post('/exemplo').set('Content-Type', 'application/json').send(corpo)

    it('grava o texto sem os caracteres invisíveis', async () => {
      app = await montar()
      const resposta = await enviar({ texto: 'Pro​posta‮ séria﻿' }).expect(201)
      expect(resposta.body.texto).toBe('Proposta séria')
    })

    it.each([25, 2_000, 50_000])('corpo com %i níveis responde 400, não erro interno', async (niveis) => {
      app = await montar()
      const corpo = `{"texto":"a","dados":${'{"a":'.repeat(niveis)}1${'}'.repeat(niveis)}}`
      const resposta = await enviar(corpo)
      expect(resposta.status).toBe(400)
      expect(resposta.body.statusCode).toBe(400)
    })
  })
})
