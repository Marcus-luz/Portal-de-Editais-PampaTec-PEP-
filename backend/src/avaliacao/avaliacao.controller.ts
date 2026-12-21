import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common'
import { JwtAuthGuard, type AuthenticatedRequest } from '../auth/jwt-auth.guard'
import { Roles } from '../auth/roles.decorator'
import { RolesGuard } from '../auth/roles.guard'
import { TipoUsuario } from '../database/enums'
import { AvaliacaoService } from './avaliacao.service'
import { RegistrarAvaliacaoDto } from './dto/registrar-avaliacao.dto'

/** Avaliação da proposta pelo avaliador designado (RF10, RF11). */
@Controller('propostas/:id/avaliacao')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(TipoUsuario.AVALIADOR)
export class AvaliacaoController {
  constructor(private readonly avaliacaoService: AvaliacaoService) {}

  /** Rubrica e a avaliação do próprio avaliador. */
  @Get()
  consultar(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.avaliacaoService.consultar(id, request.user)
  }

  /** Salva o rascunho: notas e parecer podem estar incompletos. */
  @Put()
  salvarRascunho(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RegistrarAvaliacaoDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.avaliacaoService.salvarRascunho(id, dto, request.user)
  }

  /** Envio definitivo: todas as notas e o parecer. */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  finalizar(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RegistrarAvaliacaoDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.avaliacaoService.finalizar(id, dto, request.user)
  }
}
