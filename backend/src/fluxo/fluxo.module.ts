import { Module } from '@nestjs/common'
import { AuthModule } from '../auth/auth.module'
import { FluxoController } from './fluxo.controller'
import { FluxoService } from './fluxo.service'

@Module({
  imports: [AuthModule],
  controllers: [FluxoController],
  providers: [FluxoService],
  // Submissão, triagem e decisão usam o FluxoService para mudar o status.
  exports: [FluxoService],
})
export class FluxoModule {}
