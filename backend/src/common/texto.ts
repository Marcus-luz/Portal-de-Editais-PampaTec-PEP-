/**
 * Casa com texto que tem ao menos um caractere visível. Espaços e os
 * caracteres invisíveis de largura zero (U+200B a U+200D, U+2060, U+FEFF)
 * não contam: um campo só com eles aparece vazio na tela.
 */
export const TEM_TEXTO = /[^\s​-‍⁠﻿]/

/** Texto sem espaços nas pontas; vazio quando não tem caractere visível. */
export function aparar(texto: string): string {
  return TEM_TEXTO.test(texto) ? texto.trim() : ''
}

/**
 * Caracteres que não aparecem na tela e servem para esconder texto de quem
 * lê (inclusive instruções para assistentes de IA de quem avalia):
 * - controles, menos tabulação e quebra de linha;
 * - hífen opcional, largura zero e marcas invisíveis;
 * - controles de direção do texto, que fazem um nome parecer outro;
 * - preenchedores que ocupam espaço sem desenhar nada (Hangul);
 * - "tags" e seletores de variação, usados para embutir dados (fica só o
 *   U+FE0F, que os emojis usam).
 */
const INVISIVEIS =
  /[\u0001-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180b-\u180f\u200b\u200c\u200e\u200f\u202a-\u202e\u2060-\u206f\u3164\ufe00-\ufe0e\ufeff\uffa0\ufff9-\ufffb]|[\u{e0000}-\u{e0fff}]/gu

/**
 * A junção de largura zero (U+200D) só é legítima dentro de um emoji
 * composto; fora disso é mais um caractere invisível.
 */
const JUNCAO_SOLTA =
  /(?<![\p{Extended_Pictographic}\ufe0f\u{1f3fb}-\u{1f3ff}])\u200d|\u200d(?!\p{Extended_Pictographic})/gu

/** Texto sem os caracteres invisíveis e de controle de direção. */
export function semInvisiveis(texto: string): string {
  return texto.replace(INVISIVEIS, '').replace(JUNCAO_SOLTA, '')
}
