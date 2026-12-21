/**
 * Rubrica de avaliação do MVP: cinco critérios, nota inteira de 0 a 5 e peso
 * de 20% cada, como na documentação de requisitos (diagrama de classes e
 * US11) e no protótipo da tela do avaliador. A pontuação de cada critério é
 * nota × peso, e a pontuação total vai de 0 a 5.
 *
 * A rubrica fica aqui, e não na tela: o formulário é montado a partir do que
 * a API devolve, e o cálculo é feito no backend.
 */
export interface CriterioDaRubrica {
  id: CriterioId
  nome: string
  descricao: string
  /** Fração da pontuação total (a soma dos pesos é 1). */
  peso: number
  notaMinima: number
  notaMaxima: number
}

export const CRITERIOS = ['inovacao', 'modeloNegocio', 'equipe', 'impacto', 'viabilidade'] as const
export type CriterioId = (typeof CRITERIOS)[number]
export type Notas = Record<CriterioId, number>

export const NOTA_MINIMA = 0
export const NOTA_MAXIMA = 5
export const TAMANHO_MAXIMO_DO_PARECER = 2000

function criterio(id: CriterioId, nome: string, descricao: string): CriterioDaRubrica {
  return { id, nome, descricao, peso: 0.2, notaMinima: NOTA_MINIMA, notaMaxima: NOTA_MAXIMA }
}

export const RUBRICA = {
  /** Identifica a rubrica usada em cada avaliação gravada. */
  id: 'pampatec-mvp-v1',
  nome: 'Rubrica de avaliação do MVP',
  pontuacaoMaxima: NOTA_MAXIMA,
  criterios: [
    criterio('inovacao', 'Inovação e Diferencial', 'Avalia o grau de inovação e o diferencial da solução proposta.'),
    criterio('modeloNegocio', 'Modelo de Negócio', 'Avalia a clareza e a sustentabilidade do modelo de receita.'),
    criterio('equipe', 'Equipe', 'Avalia as competências e a complementaridade da equipe.'),
    criterio('impacto', 'Impacto e Sustentabilidade', 'Avalia o impacto socioambiental e a contribuição para o desenvolvimento.'),
    criterio('viabilidade', 'Viabilidade de Mercado', 'Avalia o entendimento do mercado, dos clientes e dos concorrentes.'),
  ],
} as const satisfies {
  id: string
  nome: string
  pontuacaoMaxima: number
  criterios: readonly CriterioDaRubrica[]
}

/**
 * Confere as notas recebidas contra a rubrica. Com `exigirTodas`, falta de
 * critério é erro (avaliação definitiva); sem ela, só os valores informados
 * são conferidos. Devolve as notas válidas e as mensagens de erro.
 */
export function conferirNotas(
  entrada: Record<string, unknown>,
  exigirTodas: boolean,
): { notas: Partial<Notas>; erros: string[] } {
  const notas: Partial<Notas> = {}
  const erros: string[] = []
  const ids: readonly string[] = CRITERIOS

  for (const id of Object.keys(entrada)) {
    if (!ids.includes(id)) erros.push(`Critério desconhecido: ${id.slice(0, 40)}.`)
  }
  for (const { id, nome, notaMinima, notaMaxima } of RUBRICA.criterios) {
    const valor = entrada[id]
    if (valor === undefined || valor === null) {
      if (exigirTodas) erros.push(`Informe a nota de "${nome}".`)
      continue
    }
    if (typeof valor !== 'number' || !Number.isInteger(valor) || valor < notaMinima || valor > notaMaxima) {
      erros.push(`"${nome}": a nota deve ser um número inteiro de ${notaMinima} a ${notaMaxima}.`)
      continue
    }
    notas[id] = valor
  }
  return { notas, erros }
}

/** Pontuação total: soma de nota × peso, com duas casas decimais. */
export function pontuacaoTotal(notas: Notas): number {
  const soma = RUBRICA.criterios.reduce((total, { id, peso }) => total + notas[id] * peso, 0)
  return Math.round(soma * 100) / 100
}
