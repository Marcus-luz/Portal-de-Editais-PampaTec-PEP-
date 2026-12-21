import { Module } from '@nestjs/common'
import { AuthModule } from '../auth/auth.module'
import { AcessoController } from './acesso.controller'
import { AcessoDoAvaliadorService } from './acesso.service'
import { DesignacaoController } from './designacao.controller'
import { DesignacaoService } from './designacao.service'

@Module({
  imports: [AuthModule],
  controllers: [DesignacaoController, AcessoController],
  providers: [DesignacaoService, AcessoDoAvaliadorService],
  // A consulta da proposta e as operações de avaliação reutilizam a verificação.
  exports: [AcessoDoAvaliadorService],
})
export class AvaliadoresModule {}
