export interface CriterioConfiguracaoDto {
  id: string
  nome: string
  descricao: string
  peso: number
  notaMinima: number
  notaMaxima: number
}

export interface RubricaConfiguracaoDto {
  nome: string
  pontuacaoMaxima: number
  criterios: CriterioConfiguracaoDto[]
}
