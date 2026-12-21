import type { NestExpressApplication } from '@nestjs/platform-express'
import { origensDoFront, saltosDeProxy } from './environment'

/**
 * Ajustes do servidor HTTP que não cabem em um módulo. Fica separado do
 * main.ts para que os testes montem a aplicação com a mesma configuração.
 */
export function configurarAplicacao(app: NestExpressApplication): void {
  app.disable('x-powered-by')
  // Atrás de proxy, o endereço de quem acessa vem no cabeçalho
  // X-Forwarded-For. Só os saltos declarados são aceitos: confiar em todos
  // deixaria qualquer cliente forjar o próprio endereço.
  app.set('trust proxy', saltosDeProxy())
  // O plano de negócio completo passa do limite padrão de 100 kB.
  app.useBodyParser('json', { limit: '1mb' })
  app.enableCors({ origin: origensDoFront(), credentials: true })
}
