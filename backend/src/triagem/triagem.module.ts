import { Module } from '@nestjs/common'
import { AuthModule } from '../auth/auth.module'
import { FluxoModule } from '../fluxo/fluxo.module'
import { PendenciasController, TriagemController } from './triagem.controller'
import { TriagemService } from './triagem.service'

@Module({
  imports: [AuthModule, FluxoModule],
  controllers: [TriagemController, PendenciasController],
  providers: [TriagemService],
})
export class TriagemModule {}
