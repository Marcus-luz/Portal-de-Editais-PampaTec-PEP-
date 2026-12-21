import { BadRequestException, Injectable } from '@nestjs/common'
import { DataSource } from 'typeorm'
import { RubricaConfigurada, type CriterioConfigurado } from '../database/entities/rubrica-configurada.entity'
import type { RubricaConfiguracaoDto } from './dto/rubrica-configuracao.dto'

export const RUBRICA_PADRAO_ID = 'pampatec-mvp-v1'

@Injectable()
export class RubricaService {
  constructor(private readonly dataSource: DataSource) {}

  async consultar() {
    const rubrica = await this.dataSource.manager.findOne(RubricaConfigurada, { where: { id: RUBRICA_PADRAO_ID } })
    if (!rubrica) throw new BadRequestException('Rubrica não configurada.')
    return this.publicar(rubrica)
  }

  async salvar(dto: RubricaConfiguracaoDto) {
    const criterios = this.validar(dto)
    const existente = await this.dataSource.manager.findOne(RubricaConfigurada, { where: { id: RUBRICA_PADRAO_ID } })
    const rubrica = existente ?? this.dataSource.manager.create(RubricaConfigurada, { id: RUBRICA_PADRAO_ID })
    rubrica.nome = dto.nome.trim()
    rubrica.pontuacaoMaxima = dto.pontuacaoMaxima
    rubrica.criterios = criterios
    await this.dataSource.manager.save(rubrica)
    return this.publicar(rubrica)
  }

  private validar(dto: RubricaConfiguracaoDto): CriterioConfigurado[] {
    const erros: string[] = []
    if (!dto.nome?.trim()) erros.push('Informe o nome da rubrica.')
    if (!Array.isArray(dto.criterios) || dto.criterios.length === 0) erros.push('Inclua pelo menos um critério.')
    if (!Number.isInteger(dto.pontuacaoMaxima) || dto.pontuacaoMaxima < 1) {
      erros.push('A pontuação máxima deve ser um inteiro positivo.')
    }

    const criterios: CriterioConfigurado[] = []
    const ids = new Set<string>()
    let somaPesos = 0
    for (const criterio of dto.criterios ?? []) {
      const id = criterio.id?.trim()
      const nome = criterio.nome?.trim()
      if (!id || ids.has(id)) erros.push('Os identificadores dos critérios devem existir e ser únicos.')
      if (!nome) erros.push('Todos os critérios precisam de nome.')
      if (!Number.isFinite(criterio.peso) || criterio.peso < 0) erros.push(`O peso de "${nome || id || 'critério'}" é inválido.`)
      if (!Number.isInteger(criterio.notaMinima) || !Number.isInteger(criterio.notaMaxima)
        || criterio.notaMinima < 0 || criterio.notaMaxima <= criterio.notaMinima
        || criterio.notaMaxima > dto.pontuacaoMaxima) {
        erros.push(`Os limites da nota de "${nome || id || 'critério'}" são inválidos.`)
      }
      if (id) ids.add(id)
      somaPesos += criterio.peso
      criterios.push({
        id,
        nome,
        descricao: criterio.descricao?.trim() ?? '',
        peso: criterio.peso,
        notaMinima: criterio.notaMinima,
        notaMaxima: criterio.notaMaxima,
      })
    }
    if (Math.abs(somaPesos - 1) > 0.001) erros.push('A soma dos pesos deve ser exatamente 100%.')
    if (erros.length) throw new BadRequestException(erros)
    return criterios
  }

  private publicar(rubrica: RubricaConfigurada) {
    return {
      id: rubrica.id,
      nome: rubrica.nome,
      pontuacaoMaxima: rubrica.pontuacaoMaxima,
      criterios: rubrica.criterios,
      atualizadoEm: rubrica.atualizadoEm,
    }
  }
}
