import { MiddlewareConsumer, Module, NestModule, ValidationPipe } from '@nestjs/common'
import { APP_FILTER, APP_PIPE } from '@nestjs/core'
import type { NextFunction, Request, Response } from 'express'
import helmet from 'helmet'
import { cookieSecure } from '../config/environment'
import { HttpExceptionFilter } from './filters/http-exception.filter'
import { SemByteNuloPipe } from './pipes/sem-byte-nulo.pipe'
import { limitarRequisicoes } from './seguranca/limite-de-requisicoes.middleware'
import { conferirOrigem } from './seguranca/origem.middleware'

/** As respostas da API trazem dados de quem está logado: nada vai para cache. */
function semCache(_request: Request, response: Response, next: NextFunction): void {
  response.setHeader('Cache-Control', 'no-store')
  next()
}

/**
 * Recursos transversais aplicados a todas as rotas. Ficam em um módulo (e não
 * no main.ts) para que os testes, que montam a aplicação sem o main.ts,
 * usem exatamente a mesma configuração.
 */
@Module({
  providers: [
    { provide: APP_FILTER, useClass: HttpExceptionFilter },
    { provide: APP_PIPE, useClass: SemByteNuloPipe },
    {
      provide: APP_PIPE,
      useValue: new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
      }),
    },
  ],
})
export class CommonModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer
      .apply(
        // Cabeçalhos de segurança: sem moldura em outro site, sem adivinhar
        // o tipo do conteúdo e, quando publicado em HTTPS, só HTTPS (HSTS).
        helmet({
          frameguard: { action: 'deny' },
          // A API só entrega JSON e arquivos para download.
          contentSecurityPolicy: {
            useDefaults: false,
            directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] },
          },
          hsts: cookieSecure(),
          // O front fica em outra porta (mesmo site, outra origem).
          crossOriginResourcePolicy: { policy: 'same-site' },
        }),
        semCache,
        limitarRequisicoes(),
        conferirOrigem,
      )
      .forRoutes('*')
  }
}
