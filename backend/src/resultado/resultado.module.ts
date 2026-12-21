import { Module } from '@nestjs/common'
import { AuthModule } from '../auth/auth.module'
import { AvaliacaoModule } from '../avaliacao/avaliacao.module'
import { FluxoModule } from '../fluxo/fluxo.module'
import { ResultadoController } from './resultado.controller'
import { ResultadoService } from './resultado.service'

@Module({
  imports: [AuthModule, AvaliacaoModule, FluxoModule],
  controllers: [ResultadoController],
  providers: [ResultadoService],
})
export class ResultadoModule {}
