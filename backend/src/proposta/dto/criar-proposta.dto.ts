import { IsOptional, IsString, IsUUID, MaxLength } from 'class-validator'

export class CriarPropostaDto {
  @IsUUID('4', { message: 'Manifestação inválida.' })
  manifestacaoId!: string

  /** Obrigatório apenas na primeira proposta do usuário (RN03). */
  @IsOptional()
  @IsString()
  @MaxLength(18, { message: 'CPF ou CNPJ inválido.' })
  cpfCnpj?: string

  @IsOptional()
  @IsString()
  @MaxLength(200, { message: 'A razão social deve ter no máximo 200 caracteres.' })
  razaoSocial?: string

  @IsOptional()
  @IsString()
  @MaxLength(20, { message: 'O telefone deve ter no máximo 20 caracteres.' })
  telefone?: string
}
