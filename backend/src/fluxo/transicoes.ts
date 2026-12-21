import { StatusProposta, TipoUsuario } from '../database/enums'

export interface Transicao {
  de: StatusProposta
  para: StatusProposta
  /** Papéis que podem realizar a transição. */
  papeis: TipoUsuario[]
}

const { GESTOR, EMPREENDEDOR } = TipoUsuario
const S = StatusProposta

/**
 * Transições do MVP (RF07), com os estados da página "Definições Gerais do
 * MVP" da wiki. Qualquer par fora desta lista é recusado.
 *
 * Fluxo principal: RASCUNHO → SUBMETIDO → EM_TRIAGEM → EM_AVALIACAO →
 * DECISAO_REGISTRADA → RESULTADO_PUBLICADO. Na triagem, a proposta também
 * pode voltar para correção ou ser reprovada.
 */
export const TRANSICOES: readonly Transicao[] = [
  { de: S.RASCUNHO, para: S.SUBMETIDO, papeis: [EMPREENDEDOR] },
  { de: S.SUBMETIDO, para: S.EM_TRIAGEM, papeis: [GESTOR] },
  { de: S.EM_TRIAGEM, para: S.EM_AVALIACAO, papeis: [GESTOR] },
  { de: S.EM_TRIAGEM, para: S.PENDENTE_CORRECAO, papeis: [GESTOR] },
  { de: S.EM_TRIAGEM, para: S.REPROVADO_TRIAGEM, papeis: [GESTOR] },
  { de: S.PENDENTE_CORRECAO, para: S.EM_TRIAGEM, papeis: [EMPREENDEDOR] },
  { de: S.EM_AVALIACAO, para: S.DECISAO_REGISTRADA, papeis: [GESTOR] },
  { de: S.DECISAO_REGISTRADA, para: S.RESULTADO_PUBLICADO, papeis: [GESTOR] },
]

export function buscarTransicao(
  de: StatusProposta,
  para: StatusProposta,
): Transicao | undefined {
  return TRANSICOES.find((t) => t.de === de && t.para === para)
}

/** Destinos que exigem justificativa (reprovação e pedido de correção). */
export const EXIGEM_JUSTIFICATIVA: readonly StatusProposta[] = [
  S.PENDENTE_CORRECAO,
  S.REPROVADO_TRIAGEM,
]

/** O registro da decisão exige de 1 a 7 avaliações finalizadas. */
export const MIN_AVALIACOES = 1
export const MAX_AVALIACOES = 7

/** Registrar a decisão é a transição que depende das avaliações da banca. */
export function ehDecisaoFinal(transicao: Transicao): boolean {
  return transicao.para === S.DECISAO_REGISTRADA
}
