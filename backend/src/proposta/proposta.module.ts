import { Module } from '@nestjs/common'
import { AuthModule } from '../auth/auth.module'
import { AvaliadoresModule } from '../avaliadores/avaliadores.module'
import { FluxoModule } from '../fluxo/fluxo.module'
import { ArmazenamentoService } from './armazenamento.service'
import { PropostaController } from './proposta.controller'
import { PropostaService } from './proposta.service'

@Module({
  imports: [AuthModule, FluxoModule, AvaliadoresModule],
  controllers: [PropostaController],
  providers: [PropostaService, ArmazenamentoService],
})
export class PropostaModule {}
