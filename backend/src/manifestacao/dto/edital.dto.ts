import { IsBoolean, IsEnum, IsInt, IsISO8601, IsOptional, IsString, Matches, Max, MaxLength, Min, IsNumber, ValidateNested } from 'class-validator'
import { Type } from 'class-transformer'
import { TipoEdital } from '../../database/enums'

class CriterioRubricaDto {
  @IsString()
  @Matches(/\S/)
  @MaxLength(100)
  id!: string

  @IsString()
  @Matches(/\S/)
  @MaxLength(255)
  nome!: string

  @IsString()
  @MaxLength(1000)
  descricao!: string

  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  @Max(1)
  peso!: number

  @IsInt()
  @Min(0)
  notaMinima!: number

  @IsInt()
  @Min(1)
  notaMaxima!: number
}

class RubricaEditalDto {
  @IsOptional()
  @IsString()
  @MaxLength(40)
  id?: string

  @IsString()
  @Matches(/\S/)
  @MaxLength(255)
  nome!: string

  @IsInt()
  @Min(1)
  @Max(100)
  pontuacaoMaxima!: number

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  pontuacaoMinimaAprovacao?: number

  @ValidateNested({ each: true })
  @Type(() => CriterioRubricaDto)
  criterios!: CriterioRubricaDto[]
}

export class EditalDto {
  @IsString()
  @Matches(/\S/)
  @MaxLength(30)
  numeroEdital!: string

  @IsInt()
  @Min(1900)
  @Max(9999)
  ano!: number

  @IsString()
  @Matches(/\S/)
  @MaxLength(255)
  titulo!: string

  @IsEnum(TipoEdital)
  tipoEdital!: TipoEdital

  @IsOptional()
  @IsString()
  @MaxLength(10000)
  descricao?: string | null

  @IsOptional()
  @IsISO8601({ strict: true, strictSeparator: true })
  dataAbertura?: string | null

  @IsOptional()
  @IsISO8601({ strict: true, strictSeparator: true })
  dataEncerramento?: string | null

  @IsBoolean()
  ativo!: boolean

  @ValidateNested()
  @Type(() => RubricaEditalDto)
  rubrica!: RubricaEditalDto
}
