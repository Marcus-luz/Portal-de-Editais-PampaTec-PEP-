import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import cookieParser from 'cookie-parser'
import { AuthModule } from './auth/auth.module'
import { CommonModule } from './common/common.module'
import { databaseOptions } from './database/database-options'
import { FluxoModule } from './fluxo/fluxo.module'
import { HealthModule } from './health/health.module'
import { ManifestacaoModule } from "./manifestacao/manifestacao.module";
import { NotificacoesModule } from './notificacoes/notificacoes.module'
import { PropostaModule } from './proposta/proposta.module'
import { AvaliacaoModule } from './avaliacao/avaliacao.module'
import { AvaliadoresModule } from './avaliadores/avaliadores.module'
import { ResultadoModule } from './resultado/resultado.module'
import { TriagemModule } from './triagem/triagem.module'

@Module({
  imports: [
    TypeOrmModule.forRoot({ ...databaseOptions(), autoLoadEntities: false }),
    CommonModule,
    HealthModule,
    AuthModule,
    ManifestacaoModule,
    NotificacoesModule,
    FluxoModule,
    PropostaModule,
    TriagemModule,
    AvaliadoresModule,
    AvaliacaoModule,
    ResultadoModule,
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(cookieParser()).forRoutes('*')
  }
}
