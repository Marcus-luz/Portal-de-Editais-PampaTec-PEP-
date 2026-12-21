import { BadRequestException, Body, ConflictException, Controller, Delete, Get, HttpCode, NotFoundException, Param, ParseUUIDPipe, Post, Put, UseGuards } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { QueryFailedError, Repository } from 'typeorm'
import { JwtAuthGuard } from '../auth/jwt-auth.guard'
import { Roles } from '../auth/roles.decorator'
import { RolesGuard } from '../auth/roles.guard'
import { Edital } from '../database/entities/edital.entity'
import { Manifestacao } from '../database/entities/manifestacao.entity'
import { TipoUsuario } from '../database/enums'
import { EditalDto } from './dto/edital.dto'

@Controller('gestao/editais')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(TipoUsuario.GESTOR)
export class EditaisController {
  constructor(@InjectRepository(Edital) private readonly editais: Repository<Edital>) {}

  @Get()
  listar() {
    return this.editais.find({ order: { ano: 'DESC', criadoEm: 'DESC' } })
  }

  @Post()
  criar(@Body() dto: EditalDto) {
    if (!dto.dataAbertura) throw new BadRequestException('Informe a data e hora de abertura do edital.')
    return this.editais.save(this.editais.create(this.dados(dto)))
  }

  @Put(':id')
  atualizar(@Param('id', ParseUUIDPipe) id: string, @Body() dto: EditalDto) {
    return this.editais.manager.transaction(async (manager) => {
      const repo = manager.getRepository(Edital)
      const edital = await repo.findOne({ where: { id }, lock: { mode: 'pessimistic_write' } })
      if (!edital) throw new NotFoundException('Edital não encontrado.')
      if (edital.tipoEdital !== dto.tipoEdital && await manager.existsBy(Manifestacao, { editalId: id })) {
        throw new ConflictException('A modalidade não pode mudar depois que o edital recebe inscrições.')
      }
      return repo.save(repo.merge(edital, this.dados(dto)))
    })
  }

  @Delete(':id')
  @HttpCode(204)
  async excluir(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    try {
      const resultado = await this.editais.delete(id)
      if (!resultado.affected) throw new NotFoundException('Edital não encontrado.')
    } catch (error) {
      if (error instanceof QueryFailedError && error.driverError?.code === '23503') {
        throw new ConflictException('Este edital tem inscrições ou propostas vinculadas. Desative-o para encerrar novas inscrições.')
      }
      throw error
    }
  }

  private dados(dto: EditalDto) {
    const dataAbertura = dto.dataAbertura ? new Date(dto.dataAbertura) : null
    const dataEncerramento = dto.dataEncerramento ? new Date(dto.dataEncerramento) : null
    if (dataAbertura && dataEncerramento && dataEncerramento <= dataAbertura) {
      throw new BadRequestException('O encerramento deve ser posterior à abertura.')
    }
    if (!dto.rubrica?.criterios?.length) {
      throw new BadRequestException('Configure os tópicos e pesos da avaliação.')
    }
    if (dto.rubrica.pontuacaoMinimaAprovacao != null && dto.rubrica.pontuacaoMinimaAprovacao > dto.rubrica.pontuacaoMaxima) {
      throw new BadRequestException('A nota mínima para aprovação deve ser menor ou igual à pontuação máxima.')
    }
    const ids = new Set(dto.rubrica.criterios.map((criterio) => criterio.id))
    if (ids.size !== dto.rubrica.criterios.length) {
      throw new BadRequestException('Os identificadores dos critérios devem ser únicos.')
    }
    const somaPesos = dto.rubrica.criterios.reduce((total, criterio) => total + criterio.peso, 0)
    if (Math.abs(somaPesos - 1) > 0.001) {
      throw new BadRequestException('A soma dos pesos dos critérios deve ser 100%.')
    }
    return {
      ...dto,
      numeroEdital: dto.numeroEdital.trim(),
      titulo: dto.titulo.trim(),
      descricao: dto.descricao?.trim() || null,
      dataAbertura,
      dataEncerramento,
      rubrica: dto.rubrica,
    }
  }
}
