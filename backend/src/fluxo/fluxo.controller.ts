import { Controller, Get, Param, ParseUUIDPipe, Req, UseGuards } from '@nestjs/common'
import { JwtAuthGuard, type AuthenticatedRequest } from '../auth/jwt-auth.guard'
import { Roles } from '../auth/roles.decorator'
import { RolesGuard } from '../auth/roles.guard'
import { TipoUsuario } from '../database/enums'
import { FluxoService } from './fluxo.service'

/**
 * Só as consultas (situação atual e histórico) são expostas aqui. Não há rota genérica de
 * transição: cada mudança de status entra pela rota da própria funcionalidade
 * (submissão, triagem, decisão), que valida suas regras e chama o FluxoService.
 */
@Controller('propostas/:id')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(TipoUsuario.GESTOR, TipoUsuario.EMPREENDEDOR)
export class FluxoController {
  constructor(private readonly fluxoService: FluxoService) {}

  /** Etapa e status atuais da proposta (RF03). */
  @Get('status')
  situacao(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.fluxoService.situacao(id, request.user)
  }

  @Get('historico')
  historico(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.fluxoService.historico(id, request.user)
  }
}
