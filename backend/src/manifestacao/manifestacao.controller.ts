import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import { JwtAuthGuard, type AuthenticatedRequest } from "../auth/jwt-auth.guard";
import { Roles } from "../auth/roles.decorator";
import { RolesGuard } from "../auth/roles.guard";
import { TipoUsuario } from "../database/enums";
import { CriarManifestacaoDto } from "./dto/criar-manifestacao.dto";
import { ManifestacaoService } from "./manifestacao.service";

@Controller()
export class ManifestacaoController {
  constructor(private readonly manifestacaoService: ManifestacaoService) {}

  @Post("manifestacoes")
  @HttpCode(HttpStatus.CREATED)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(TipoUsuario.EMPREENDEDOR)
  criar(@Body() dto: CriarManifestacaoDto, @Req() request: AuthenticatedRequest) {
    return this.manifestacaoService.criar(dto, request.user.id);
  }

  /** Manifestações do empreendedor autenticado. */
  @Get("manifestacoes/minhas")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(TipoUsuario.EMPREENDEDOR)
  listarMinhas(@Req() request: AuthenticatedRequest) {
    return this.manifestacaoService.listarDoUsuario(request.user.id);
  }

  /** Editais abertos; consulta pública. */
  @Get("editais")
  listarEditais() {
    return this.manifestacaoService.listarEditais();
  }
}
