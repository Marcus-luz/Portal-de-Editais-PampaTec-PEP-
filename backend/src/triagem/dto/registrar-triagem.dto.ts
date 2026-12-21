import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator'
import { DecisaoTriagem } from '../../database/enums'

export class RegistrarTriagemDto {
  @IsEnum(DecisaoTriagem, {
    message: 'Decisão inválida: use APROVADA, AJUSTE_SOLICITADO ou REPROVADA.',
  })
  decisao!: DecisaoTriagem

  /** Verificação de elegibilidade tecnológica (RN01). */
  @IsBoolean({ message: 'Informe se a proposta é de base tecnológica.' })
  elegivelBaseTecnologica!: boolean

  /**
   * Obrigatória para reprovar ou solicitar correção (o serviço confere);
   * opcional ao aprovar.
   */
  @IsOptional()
  @IsString({ message: 'Justificativa inválida.' })
  @MaxLength(5000, { message: 'A justificativa deve ter no máximo 5000 caracteres.' })
  justificativa?: string | null

  /**
   * O que o empreendedor precisa corrigir; obrigatório ao solicitar correção.
   * Cada item tem `campo` (chave de uma pergunta do formulário) ou
   * `tipoDocumento`, e `descricao`. O serviço confere cada item.
   */
  @IsOptional()
  @IsArray({ message: 'Pendências inválidas.' })
  @ArrayMaxSize(30, { message: 'Registre no máximo 30 pendências.' })
  pendencias?: unknown[]
}
