import { Controller, Get, Req, UseGuards } from '@nestjs/common'
import { JwtAuthGuard, type AuthenticatedRequest } from '../auth/jwt-auth.guard'
import { Roles } from '../auth/roles.decorator'
import { RolesGuard } from '../auth/roles.guard'
import { TipoUsuario } from '../database/enums'
import { AcessoDoAvaliadorService } from './acesso.service'

/** Área de trabalho do avaliador: só as propostas atribuídas a ele (RF09). */
@Controller('avaliador')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(TipoUsuario.AVALIADOR)
export class AcessoController {
  constructor(private readonly acesso: AcessoDoAvaliadorService) {}

  @Get('propostas')
  propostasAtribuidas(@Req() request: AuthenticatedRequest) {
    return this.acesso.propostasAtribuidas(request.user)
  }
}
