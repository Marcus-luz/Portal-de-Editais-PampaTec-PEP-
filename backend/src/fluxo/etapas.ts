import { StatusProposta } from '../database/enums'

/**
 * Etapas do processo vistas pelo empreendedor (RF03). Cada status pertence a
 * uma etapa; a etapa diz em que fase a proposta está e o status, o que
 * acontece dentro dela.
 */
export enum Etapa {
  PREENCHIMENTO = 'PREENCHIMENTO',
  TRIAGEM = 'TRIAGEM',
  AVALIACAO = 'AVALIACAO',
  RESULTADO = 'RESULTADO',
}

/** Etapas na ordem do processo, com o nome mostrado na tela. */
export const ETAPAS: readonly { id: Etapa; rotulo: string }[] = [
  { id: Etapa.PREENCHIMENTO, rotulo: 'Preenchimento' },
  { id: Etapa.TRIAGEM, rotulo: 'Triagem' },
  { id: Etapa.AVALIACAO, rotulo: 'Avaliação' },
  { id: Etapa.RESULTADO, rotulo: 'Resultado' },
]

const ETAPA_DO_STATUS: Record<StatusProposta, Etapa> = {
  [StatusProposta.RASCUNHO]: Etapa.PREENCHIMENTO,
  [StatusProposta.SUBMETIDO]: Etapa.TRIAGEM,
  [StatusProposta.EM_TRIAGEM]: Etapa.TRIAGEM,
  [StatusProposta.PENDENTE_CORRECAO]: Etapa.TRIAGEM,
  // Reprovada na triagem: o processo terminou nessa etapa.
  [StatusProposta.REPROVADO_TRIAGEM]: Etapa.TRIAGEM,
  [StatusProposta.EM_AVALIACAO]: Etapa.AVALIACAO,
  [StatusProposta.DECISAO_REGISTRADA]: Etapa.RESULTADO,
  [StatusProposta.RESULTADO_PUBLICADO]: Etapa.RESULTADO,
}

export function etapaDoStatus(status: StatusProposta): Etapa {
  return ETAPA_DO_STATUS[status]
}

export type SituacaoDaEtapa = 'CONCLUIDA' | 'ATUAL' | 'PENDENTE'

/** Todas as etapas, marcando as concluídas, a atual e as que faltam. */
export function etapasDaProposta(
  status: StatusProposta,
): { id: Etapa; rotulo: string; situacao: SituacaoDaEtapa }[] {
  const atual = ETAPAS.findIndex((etapa) => etapa.id === etapaDoStatus(status))
  return ETAPAS.map((etapa, indice) => ({
    ...etapa,
    situacao: indice < atual ? 'CONCLUIDA' : indice === atual ? 'ATUAL' : 'PENDENTE',
  }))
}
