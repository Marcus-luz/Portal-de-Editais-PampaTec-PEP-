import {
  Body,
  Controller,
  DefaultValuePipe,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  Res,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common'
import { FileInterceptor } from '@nestjs/platform-express'
import type { Response } from 'express'
import { JwtAuthGuard, type AuthenticatedRequest } from '../auth/jwt-auth.guard'
import { Roles } from '../auth/roles.decorator'
import { RolesGuard } from '../auth/roles.guard'
import { TipoUsuario } from '../database/enums'
import { TAMANHO_MAXIMO_BYTES } from './documentos'
import { FORMULARIO } from './formulario'
import { AnexarDocumentoDto } from './dto/anexar-documento.dto'
import { AtualizarPropostaDto } from './dto/atualizar-proposta.dto'
import { CriarPropostaDto } from './dto/criar-proposta.dto'
import {
  PROPOSTAS_POR_PAGINA,
  PropostaService,
  type ArquivoEnviado,
} from './proposta.service'

const { AVALIADOR, EMPREENDEDOR, GESTOR } = TipoUsuario

@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
export class PropostaController {
  constructor(private readonly propostaService: PropostaService) {}

  /** Dados de empreendedor do usuário; `null` antes da primeira proposta. */
  @Get('empreendedores/eu')
  @Roles(EMPREENDEDOR)
  async cadastroDoEmpreendedor(@Req() request: AuthenticatedRequest) {
    return {
      empreendedor: await this.propostaService.cadastroDoEmpreendedor(request.user.id),
    }
  }

  @Post('propostas')
  @HttpCode(HttpStatus.CREATED)
  @Roles(EMPREENDEDOR)
  criar(@Body() dto: CriarPropostaDto, @Req() request: AuthenticatedRequest) {
    return this.propostaService.criar(dto, request.user)
  }

  /** Painel do gestor: propostas enviadas, com etapa e status (RF05). */
  @Get('propostas')
  @Roles(GESTOR)
  listarParaGestao(
    @Query('pagina', new DefaultValuePipe(1), ParseIntPipe) pagina: number,
    @Query('porPagina', new DefaultValuePipe(PROPOSTAS_POR_PAGINA), ParseIntPipe)
    porPagina: number,
  ) {
    return this.propostaService.listarParaGestao(pagina, porPagina)
  }

  @Get('propostas/minhas')
  @Roles(EMPREENDEDOR)
  listarMinhas(@Req() request: AuthenticatedRequest) {
    return this.propostaService.listarDoUsuario(request.user.id)
  }

  /** Seções e perguntas do plano de negócio, para montar o formulário. */
  @Get('propostas/formulario')
  @Roles(EMPREENDEDOR, GESTOR, AVALIADOR)
  formulario() {
    return FORMULARIO
  }

  @Get('propostas/:id')
  @Roles(EMPREENDEDOR, GESTOR, AVALIADOR)
  buscar(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.propostaService.buscar(id, request.user)
  }

  /** Salvamento do rascunho (manual ou automático). */
  @Patch('propostas/:id')
  @Roles(EMPREENDEDOR)
  atualizar(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AtualizarPropostaDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.propostaService.atualizar(id, dto, request.user)
  }

  /** Envio de arquivo em `multipart/form-data`, campo `arquivo`. */
  @Post('propostas/:id/documentos')
  @HttpCode(HttpStatus.CREATED)
  @Roles(EMPREENDEDOR)
  @UseInterceptors(
    FileInterceptor('arquivo', {
      limits: { fileSize: TAMANHO_MAXIMO_BYTES, files: 1 },
    }),
  )
  anexar(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AnexarDocumentoDto,
    @UploadedFile() arquivo: ArquivoEnviado | undefined,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.propostaService.anexar(id, dto.tipoDocumento, arquivo, request.user)
  }

  @Get('propostas/:id/documentos/:documentoId')
  @Roles(EMPREENDEDOR, GESTOR, AVALIADOR)
  async baixar(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('documentoId', ParseUUIDPipe) documentoId: string,
    @Req() request: AuthenticatedRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const { documento, conteudo } = await this.propostaService.baixar(
      id,
      documentoId,
      request.user,
    )
    // O arquivo é sempre baixado, nunca aberto como página pelo navegador.
    response.setHeader('X-Content-Type-Options', 'nosniff')
    return new StreamableFile(conteudo, {
      type: documento.mimeType,
      length: documento.tamanhoBytes,
      disposition: `attachment; filename*=UTF-8''${encodeURIComponent(documento.nomeArquivo)}`,
    })
  }

  /** Submissão definitiva (ou reenvio após pedido de ajuste). */
  @Post('propostas/:id/submissao')
  @HttpCode(HttpStatus.OK)
  @Roles(EMPREENDEDOR)
  submeter(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.propostaService.submeter(id, request.user)
  }
}
