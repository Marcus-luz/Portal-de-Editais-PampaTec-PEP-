import { NestFactory } from '@nestjs/core'
import type { NestExpressApplication } from '@nestjs/platform-express'
import { AppModule } from './app.module'
import { configurarAplicacao } from './config/aplicacao'

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule)
  configurarAplicacao(app)
  await app.listen(Number(process.env.PORT ?? 3000), '0.0.0.0')
}

void bootstrap()
