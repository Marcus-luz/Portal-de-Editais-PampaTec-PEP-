import { RUBRICA } from '../avaliacao/rubrica'

export interface RubricaDaConsolidacao {
  id: string
  nome: string
  pontuacaoMaxima: number
  pontuacaoMinimaAprovacao?: number
  criterios: readonly {
    id: string
    nome: string
    descricao: string
    peso: number
    notaMinima: number
    notaMaxima: number
  }[]
}

/**
 * Consolidação das avaliações da banca (RF12), pelo método aprovado para o
 * MVP: média aritmética de cada critério entre as avaliações finalizadas.
 * A pontuação total é a soma de média × peso.
 *
 * O mínimo do total é definido pelo edital e vale na mesma proporção para
 * cada critério. O padrão para editais sem mínimo configurado é 50%.
 */
export const PERCENTUAL_MINIMO = 0.5

export interface CriterioConsolidado {
  id: string
  nome: string
  /** Média das notas, com duas casas. */
  media: number
  notaMaxima: number
  /** Menor média que atende à RN06 neste critério. */
  minimo: number
  atingeMinimo: boolean
}

export interface Consolidado {
  criterios: CriterioConsolidado[]
  /** Pontuação consolidada na escala da rubrica, com duas casas. */
  pontuacaoTotal: number
  pontuacaoMaxima: number
  /** Menor pontuação total que atende à RN06. */
  minimoTotal: number
  atingeMinimoTotal: boolean
  /** Atinge o mínimo do total e de todos os critérios. */
  atendeMinimos: boolean
}

const duasCasas = (valor: number) => Math.round(valor * 100) / 100

/**
 * Consolida as notas de uma ou mais avaliações. As comparações com o mínimo
 * usam as somas inteiras das notas, e não as médias arredondadas, para que
 * um arredondamento nunca aprove nem reprove ninguém.
 */
export function consolidar(avaliacoes: Record<string, number>[], rubrica: RubricaDaConsolidacao = RUBRICA): Consolidado {
  const n = avaliacoes.length
  if (n === 0) throw new Error('Não há avaliações para consolidar.')

  const { pontuacaoMaxima } = rubrica
  const minimoTotal = rubrica.pontuacaoMinimaAprovacao ?? pontuacaoMaxima * PERCENTUAL_MINIMO
  const percentualMinimo = minimoTotal / pontuacaoMaxima
  const criterios = rubrica.criterios.map(({ id, nome, notaMaxima }) => {
    const soma = avaliacoes.reduce((total, notas) => total + notas[id], 0)
    const minimo = notaMaxima * percentualMinimo
    return {
      id,
      nome,
      media: duasCasas(soma / n),
      notaMaxima,
      minimo,
      atingeMinimo: soma + 1e-9 >= minimo * n,
      soma,
    }
  })

  // Todos os pesos são iguais na rubrica do MVP, mas o cálculo não depende
  // disso: total = Σ (soma do critério × peso) / n.
  const somaPonderada = rubrica.criterios.reduce(
    (total, criterio) => {
      const somaNotas = criterios.find((c) => c.id === criterio.id)?.soma ?? 0
      return total + rubrica.pontuacaoMaxima * criterio.peso * (somaNotas / criterio.notaMaxima)
    },
    0,
  )
  // Tolerância para o erro de ponto flutuante dos pesos (0,2 não é exato).
  const atingeMinimoTotal = somaPonderada + 1e-9 >= minimoTotal * n

  return {
    criterios: criterios.map(({ soma: _soma, ...criterio }) => criterio),
    pontuacaoTotal: duasCasas(somaPonderada / n),
    pontuacaoMaxima,
    minimoTotal,
    atingeMinimoTotal,
    atendeMinimos: atingeMinimoTotal && criterios.every((criterio) => criterio.atingeMinimo),
  }
}
