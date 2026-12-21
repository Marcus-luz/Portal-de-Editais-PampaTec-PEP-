import { TipoDocumento } from '../database/enums'

/** Tamanho máximo de cada arquivo enviado: 10 MB. */
export const TAMANHO_MAXIMO_BYTES = 10 * 1024 * 1024

/**
 * Tetos de envio. As versões antigas nunca são apagadas; sem teto, uma
 * conta poderia encher o disco reenviando o mesmo documento.
 *
 * Valem por rodada de edição: quando o gestor pede ajuste, a contagem
 * recomeça, para que o teto nunca impeça de atender ao pedido.
 */
export const MAX_VERSOES_POR_DOCUMENTO = 10
export const MAX_ARQUIVOS_POR_PROPOSTA = 20

/**
 * Documentos exigidos na submissão. A Wiki não lista os documentos do
 * edital; a relação é provisória, como os tipos (modelo relacional, 1.2).
 */
export const DOCUMENTOS_OBRIGATORIOS: readonly TipoDocumento[] = [
  TipoDocumento.PLANO_DE_NEGOCIO,
  TipoDocumento.DOCUMENTO_PESSOAL,
]

export const ROTULO_DO_DOCUMENTO: Record<TipoDocumento, string> = {
  [TipoDocumento.PLANO_DE_NEGOCIO]: 'Plano de negócio',
  [TipoDocumento.DOCUMENTO_PESSOAL]: 'Documento pessoal',
  [TipoDocumento.COMPROVANTE]: 'Comprovante',
  [TipoDocumento.OUTRO]: 'Outro documento',
}

export interface FormatoDeArquivo {
  mimeType: string
  extensao: string
}

const FORMATOS: readonly (FormatoDeArquivo & { assinatura: number[] })[] = [
  { mimeType: 'application/pdf', extensao: '.pdf', assinatura: [0x25, 0x50, 0x44, 0x46, 0x2d] },
  { mimeType: 'image/png', extensao: '.png', assinatura: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
  { mimeType: 'image/jpeg', extensao: '.jpg', assinatura: [0xff, 0xd8, 0xff] },
]

/**
 * Identifica o formato pelos primeiros bytes do conteúdo. O tipo informado
 * pelo navegador e a extensão do nome não são confiáveis.
 */
export function identificarFormato(conteudo: Buffer): FormatoDeArquivo | null {
  const formato = FORMATOS.find(({ assinatura }) =>
    assinatura.every((byte, i) => conteudo[i] === byte),
  )
  return formato ? { mimeType: formato.mimeType, extensao: formato.extensao } : null
}
