import {
  Body,
  Controller,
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
import { RegistrarDecisaoDto } from './dto/registrar-decisao.dto'
import { ResultadoService } from './resultado.service'

/**
 * Consolidação das avaliações e decisão sobre a proposta (RF12, RF13). Só o
 * gestor: a decisão é sigilosa até a publicação do resultado.
 */
@Controller('propostas/:id')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(TipoUsuario.GESTOR)
export class ResultadoController {
  constructor(private readonly resultadoService: ResultadoService) {}

  /** Notas e pareceres por avaliador, médias e conferência dos mínimos. */
  @Get('consolidacao')
  consultar(@Param('id', ParseUUIDPipe) id: string) {
    return this.resultadoService.consultar(id)
  }

  @Post('decisao')
  @HttpCode(HttpStatus.CREATED)
  decidir(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RegistrarDecisaoDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.resultadoService.decidir(id, dto, request.user)
  }

  @Post('resultado/publicacao')
  @HttpCode(HttpStatus.NO_CONTENT)
  publicar(@Param('id', ParseUUIDPipe) id: string, @Req() request: AuthenticatedRequest) {
    return this.resultadoService.publicar(id, request.user)
  }

  @Get('resultado')
  @Roles(TipoUsuario.EMPREENDEDOR)
  resultadoPublicado(@Param('id', ParseUUIDPipe) id: string, @Req() request: AuthenticatedRequest) {
    return this.resultadoService.resultadoPublicado(id, request.user)
  }
}
