import { IsNotEmpty, IsString, IsUUID, Matches, MaxLength } from "class-validator";

import { TEM_TEXTO as COM_TEXTO } from "../../common/texto";

export class CriarManifestacaoDto {
  @IsString()
  @IsNotEmpty({ message: "Nome do empreendedor é obrigatório." })
  @Matches(COM_TEXTO, { message: "Nome do empreendedor é obrigatório." })
  @MaxLength(200)
  nomeEmpreendedor!: string;

  @IsString()
  @IsNotEmpty({ message: "Título da proposta é obrigatório." })
  @Matches(COM_TEXTO, { message: "Título da proposta é obrigatório." })
  @MaxLength(255)
  tituloProposta!: string;

  @IsString()
  @IsNotEmpty({ message: "Base tecnológica é obrigatória." })
  @Matches(COM_TEXTO, { message: "Base tecnológica é obrigatória." })
  @MaxLength(5000, {
    message: "A base tecnológica deve ter no máximo 5000 caracteres.",
  })
  baseTecnologica!: string;

  @IsUUID("4", { message: "Edital inválido." })
  @IsNotEmpty({ message: "Edital é obrigatório." })
  editalId!: string;
}
