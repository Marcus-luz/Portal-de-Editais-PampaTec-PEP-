import { Controller, Get, HttpCode, Param, Patch, Query, Req, UseGuards } from '@nestjs/common'
import { IsOptional, IsString, MaxLength } from 'class-validator'
import { JwtAuthGuard, type AuthenticatedRequest } from '../auth/jwt-auth.guard'
import { NotificacoesService } from './notificacoes.service'

class ConsultaDeNotificacoes {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  antes?: string
}

@Controller('notificacoes')
@UseGuards(JwtAuthGuard)
export class NotificacoesController {
  constructor(private readonly notificacoes: NotificacoesService) {}

  @Get()
  listar(@Req() requisicao: AuthenticatedRequest, @Query() consulta: ConsultaDeNotificacoes) {
    return this.notificacoes.listar(requisicao.user, consulta.antes)
  }

  @Patch(':id/lida')
  @HttpCode(204)
  marcarComoLida(@Req() requisicao: AuthenticatedRequest, @Param('id') id: string) {
    return this.notificacoes.marcarComoLida(requisicao.user, id)
  }
}
