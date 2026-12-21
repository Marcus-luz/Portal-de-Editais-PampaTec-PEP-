import { Module } from '@nestjs/common'
import { AuthModule } from '../auth/auth.module'
import { AvaliadoresModule } from '../avaliadores/avaliadores.module'
import { AvaliacaoController } from './avaliacao.controller'
import { AvaliacaoService } from './avaliacao.service'
import { RubricaService } from './rubrica.service'
import { RubricaController } from './rubrica.controller'

@Module({
  imports: [AuthModule, AvaliadoresModule],
  controllers: [AvaliacaoController, RubricaController],
  providers: [AvaliacaoService, RubricaService],
  // A consolidação lê as avaliações finalizadas por aqui.
  exports: [AvaliacaoService],
})
export class AvaliacaoModule {}
