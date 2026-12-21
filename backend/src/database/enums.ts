// Enumerações do modelo relacional (docs/database/modelo-relacional.md).
// Persistidas como varchar + CHECK, para facilitar evolução via migration.

export enum TipoUsuario {
  GESTOR = "GESTOR",
  AVALIADOR = "AVALIADOR",
  EMPREENDEDOR = "EMPREENDEDOR",
}

export enum TipoEdital {
  INCUBACAO = "INCUBACAO",
  ASSOCIADA = "ASSOCIADA",
}

export enum PotencialPoluidor {
  BAIXO = "BAIXO",
  MEDIO = "MEDIO",
  ALTO = "ALTO",
}

/**
 * Estados da proposta no MVP, com os identificadores da página "Definições
 * Gerais do MVP" da wiki.
 */
export enum StatusProposta {
  /** Em preenchimento pelo empreendedor; ainda não entrou no processo. */
  RASCUNHO = "RASCUNHO",
  /** Enviada pelo empreendedor. */
  SUBMETIDO = "SUBMETIDO",
  /** Em conferência administrativa. */
  EM_TRIAGEM = "EM_TRIAGEM",
  /** A triagem pediu ajuste de documentos ou de informações. */
  PENDENTE_CORRECAO = "PENDENTE_CORRECAO",
  /** Disponibilizada à banca avaliadora. */
  EM_AVALIACAO = "EM_AVALIACAO",
  /** Não aprovada na triagem. */
  REPROVADO_TRIAGEM = "REPROVADO_TRIAGEM",
  /** Avaliações consolidadas e decisão registrada internamente. */
  DECISAO_REGISTRADA = "DECISAO_REGISTRADA",
  /** Resultado disponibilizado oficialmente ao empreendedor. */
  RESULTADO_PUBLICADO = "RESULTADO_PUBLICADO",
}

export enum TipoDocumento {
  PLANO_DE_NEGOCIO = "PLANO_DE_NEGOCIO",
  DOCUMENTO_PESSOAL = "DOCUMENTO_PESSOAL",
  COMPROVANTE = "COMPROVANTE",
  OUTRO = "OUTRO",
}

export enum DecisaoTriagem {
  APROVADA = "APROVADA",
  AJUSTE_SOLICITADO = "AJUSTE_SOLICITADO",
  REPROVADA = "REPROVADA",
}

/** Decisão sobre a proposta depois da consolidação das avaliações (RF13). */
export enum ResultadoDaDecisao {
  SELECIONADA = "SELECIONADA",
  NAO_SELECIONADA = "NAO_SELECIONADA",
}

/** Gera o trecho SQL `"coluna" IN ('A', 'B', ...)` para uso em @Check. */
export function sqlIn(coluna: string, valores: Record<string, string>): string {
  const lista = Object.values(valores)
    .map((valor) => `'${valor}'`)
    .join(", ");
  return `"${coluna}" IN (${lista})`;
}

/**
 * Status aceitos em historico_status: todos, menos RASCUNHO. O histórico
 * começa na submissão; rascunho não gera registro.
 */
export const StatusHistorico: Record<string, string> = Object.fromEntries(
  Object.entries(StatusProposta).filter(
    ([, valor]) => valor !== StatusProposta.RASCUNHO,
  ),
);

export enum StatusManifestacao {
  MANIFESTACAO_REGISTRADA = "MANIFESTACAO_REGISTRADA",
}
