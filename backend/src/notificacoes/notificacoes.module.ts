import { Module } from '@nestjs/common'
import { AuthModule } from '../auth/auth.module'
import { NotificacoesController } from './notificacoes.controller'
import { NotificacoesService } from './notificacoes.service'

@Module({
  imports: [AuthModule],
  controllers: [NotificacoesController],
  providers: [NotificacoesService],
})
export class NotificacoesModule {}
