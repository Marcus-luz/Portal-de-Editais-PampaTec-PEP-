import { Body, Controller, Get, Put, UseGuards } from '@nestjs/common'
import { JwtAuthGuard } from '../auth/jwt-auth.guard'
import { Roles } from '../auth/roles.decorator'
import { RolesGuard } from '../auth/roles.guard'
import { TipoUsuario } from '../database/enums'
import type { RubricaConfiguracaoDto } from './dto/rubrica-configuracao.dto'
import { RubricaService } from './rubrica.service'

@Controller('gestao/rubrica')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(TipoUsuario.GESTOR)
export class RubricaController {
  constructor(private readonly rubricas: RubricaService) {}

  @Get()
  consultar() {
    return this.rubricas.consultar()
  }

  @Put()
  salvar(@Body() dto: RubricaConfiguracaoDto) {
    return this.rubricas.salvar(dto)
  }
}
