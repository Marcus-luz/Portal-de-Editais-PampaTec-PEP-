import { IsObject, IsOptional, IsString, MaxLength } from 'class-validator'

export class RegistrarAvaliacaoDto {
  /**
   * Nota de cada critério da rubrica, pela chave do critério
   * (`{ "inovacao": 4, ... }`). O serviço confere as chaves e os limites.
   */
  @IsOptional()
  @IsObject({ message: 'Notas inválidas.' })
  notas?: Record<string, unknown>

  @IsOptional()
  @IsString({ message: 'Parecer inválido.' })
  @MaxLength(20000, { message: 'Parecer inválido.' })
  parecer?: string | null
}
