import {
  ArgumentMetadata,
  BadRequestException,
  Injectable,
  PipeTransform,
} from '@nestjs/common'
import { semInvisiveis } from '../texto'

const ORIGENS = ['body', 'query', 'param']

/** Níveis de objetos e listas, uns dentro dos outros, aceitos na entrada. */
export const PROFUNDIDADE_MAXIMA = 20

/**
 * Caracteres que o PostgreSQL não grava: o nulo (U+0000), recusado em texto
 * e em jsonb, e metade de um par substituto sem a outra metade (texto
 * Unicode malformado), recusada em jsonb.
 */
const INVALIDO =
  /\u0000|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/

function limparTexto(texto: string): string {
  if (INVALIDO.test(texto)) {
    throw new BadRequestException('O texto enviado contém um caractere inválido.')
  }
  return semInvisiveis(texto)
}

/** Confere e limpa os textos de um valor, alterando objetos e listas no lugar. */
function tratar(valor: unknown, nivel = 0): unknown {
  if (typeof valor === 'string') return limparTexto(valor)
  if (valor === null || typeof valor !== 'object' || Buffer.isBuffer(valor)) return valor
  if (nivel >= PROFUNDIDADE_MAXIMA) {
    throw new BadRequestException('Os dados enviados têm níveis demais, uns dentro dos outros.')
  }

  const registro = valor as Record<string, unknown>
  for (const chave of Object.keys(registro)) {
    if (INVALIDO.test(chave)) {
      throw new BadRequestException('O texto enviado contém um caractere inválido.')
    }
    registro[chave] = tratar(registro[chave], nivel + 1)
  }
  return valor
}

/**
 * Trata os dados de entrada antes da validação de cada rota:
 * - recusa texto com caractere que o banco não aceita; sem isto, o valor
 *   chegaria ao banco e a rota responderia 500;
 * - remove caracteres invisíveis e de controle de direção (ver `semInvisiveis`);
 * - recusa dados aninhados além de `PROFUNDIDADE_MAXIMA`, que derrubariam a
 *   validação com erro interno;
 * - recusa requisição sem corpo (ou com corpo que não é JSON nem formulário)
 *   nas rotas que esperam um objeto de dados.
 */
@Injectable()
export class SemByteNuloPipe implements PipeTransform {
  transform(valor: unknown, metadata: ArgumentMetadata): unknown {
    // `data` vazio: a rota pediu o corpo inteiro (@Body() dto), não um campo.
    if (
      metadata.type === 'body' &&
      metadata.data === undefined &&
      (valor === null || typeof valor !== 'object')
    ) {
      throw new BadRequestException('Envie os dados da requisição em JSON.')
    }
    return ORIGENS.includes(metadata.type) ? tratar(valor) : valor
  }
}
