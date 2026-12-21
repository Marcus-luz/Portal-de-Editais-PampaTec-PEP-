import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common'
import { JwtAuthGuard, type AuthenticatedRequest } from '../auth/jwt-auth.guard'
import { Roles } from '../auth/roles.decorator'
import { RolesGuard } from '../auth/roles.guard'
import { TipoUsuario } from '../database/enums'
import { DesignacaoService } from './designacao.service'
import { DesignarAvaliadorDto } from './dto/designar-avaliador.dto'

/** Designação de avaliadores (RF08); só o gestor acessa. */
@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(TipoUsuario.GESTOR)
export class DesignacaoController {
  constructor(private readonly designacaoService: DesignacaoService) {}

  /** Usuários com perfil de avaliador que podem ser designados. */
  @Get('avaliadores')
  listarAvaliadores() {
    return this.designacaoService.listarAvaliadores()
  }

  @Get('propostas/:id/avaliadores')
  listarDaProposta(@Param('id', ParseUUIDPipe) id: string) {
    return this.designacaoService.listarDaProposta(id)
  }

  @Post('propostas/:id/avaliadores')
  @HttpCode(HttpStatus.CREATED)
  designar(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DesignarAvaliadorDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.designacaoService.designar(id, dto.usuarioId, request.user)
  }

  @Delete('propostas/:id/avaliadores/:usuarioId')
  @HttpCode(HttpStatus.OK)
  remover(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('usuarioId', ParseUUIDPipe) usuarioId: string,
  ) {
    return this.designacaoService.remover(id, usuarioId)
  }
}
