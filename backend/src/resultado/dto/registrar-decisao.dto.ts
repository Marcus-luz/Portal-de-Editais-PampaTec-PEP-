import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator'
import { ResultadoDaDecisao } from '../../database/enums'

export const TAMANHO_MAXIMO_DA_JUSTIFICATIVA = 5000

export class RegistrarDecisaoDto {
  @IsEnum(ResultadoDaDecisao, {
    message: 'Decisão inválida: use SELECIONADA ou NAO_SELECIONADA.',
  })
  decisao!: ResultadoDaDecisao

  /** Obrigatória na não seleção (o serviço confere); opcional na seleção. */
  @IsOptional()
  @IsString({ message: 'Justificativa inválida.' })
  @MaxLength(TAMANHO_MAXIMO_DA_JUSTIFICATIVA, {
    message: `A justificativa deve ter no máximo ${TAMANHO_MAXIMO_DA_JUSTIFICATIVA} caracteres.`,
  })
  justificativa?: string | null
}
