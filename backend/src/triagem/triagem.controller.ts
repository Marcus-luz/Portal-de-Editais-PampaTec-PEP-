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
import { RegistrarTriagemDto } from './dto/registrar-triagem.dto'
import { TriagemService } from './triagem.service'

/** Pendências apontadas na triagem (RF04), para o dono da proposta e o gestor. */
@Controller('propostas/:id/pendencias')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(TipoUsuario.EMPREENDEDOR, TipoUsuario.GESTOR)
export class PendenciasController {
  constructor(private readonly triagemService: TriagemService) {}

  @Get()
  listar(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.triagemService.pendencias(id, request.user)
  }
}

/** Triagem das propostas enviadas (RF06); só o gestor acessa. */
@Controller('propostas/:id/triagem')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(TipoUsuario.GESTOR)
export class TriagemController {
  constructor(private readonly triagemService: TriagemService) {}

  /** Base tecnológica declarada e triagens já registradas. */
  @Get()
  consultar(@Param('id', ParseUUIDPipe) id: string) {
    return this.triagemService.consultar(id)
  }

  /** O gestor assume a conferência da proposta enviada. */
  @Post('inicio')
  @HttpCode(HttpStatus.OK)
  iniciar(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.triagemService.iniciar(id, request.user)
  }

  /** Decisão: aprovar, solicitar correção ou reprovar. */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  registrar(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RegistrarTriagemDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.triagemService.registrar(id, dto, request.user)
  }
}
