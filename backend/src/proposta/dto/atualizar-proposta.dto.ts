import { IsEnum, IsObject, IsOptional, IsString, MaxLength } from 'class-validator'
import { PotencialPoluidor } from '../../database/enums'

/**
 * Salvamento de rascunho: todos os campos são opcionais e aceitam `null`
 * (campo ainda não preenchido). A exigência fica para a submissão.
 */
export class AtualizarPropostaDto {
  @IsOptional()
  @IsString()
  @MaxLength(255, { message: 'O título deve ter no máximo 255 caracteres.' })
  titulo?: string

  @IsOptional()
  @IsString()
  @MaxLength(20000, { message: 'O resumo executivo deve ter no máximo 20000 caracteres.' })
  resumoExecutivo?: string | null

  @IsOptional()
  @IsEnum(PotencialPoluidor, { message: 'Potencial poluidor inválido.' })
  potencialPoluidor?: PotencialPoluidor | null

  /**
   * Respostas das demais perguntas, pela chave da pergunta. Só as chaves
   * enviadas são alteradas; `null` apaga a resposta. O serviço confere as
   * chaves e os valores contra o formulário.
   */
  @IsOptional()
  @IsObject({ message: 'Respostas inválidas.' })
  respostas?: Record<string, unknown>
}
