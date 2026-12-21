import { HttpException, HttpStatus } from '@nestjs/common'
import type { NextFunction, Request, Response } from 'express'
import { limiteDeRequisicoesPorMinuto } from '../../config/environment'
import { redeDeOrigem } from '../rede-de-origem'

const JANELA_MS = 60 * 1000

interface Contador {
  total: number
  expiraEm: number
}

/**
 * Limite geral de requisições por endereço de origem, em janelas de um
 * minuto. A contagem fica em memória: vale por instância da API. O limite
 * de login (LoginAttemptsService) continua valendo à parte.
 *
 * Cada chamada cria um contador próprio; a aplicação usa um só.
 */
export function limitarRequisicoes(maximo = limiteDeRequisicoesPorMinuto()) {
  const contadores = new Map<string, Contador>()

  return (request: Request, response: Response, next: NextFunction): void => {
    if (maximo <= 0) return next()

    const agora = Date.now()
    if (contadores.size > 10_000) {
      for (const [chave, contador] of contadores) {
        if (contador.expiraEm <= agora) contadores.delete(chave)
      }
    }

    const chave = redeDeOrigem(request.ip ?? 'desconhecida')
    let contador = contadores.get(chave)
    if (!contador || contador.expiraEm <= agora) {
      contador = { total: 0, expiraEm: agora + JANELA_MS }
      contadores.set(chave, contador)
    }
    contador.total += 1

    if (contador.total > maximo) {
      response.setHeader('Retry-After', Math.ceil((contador.expiraEm - agora) / 1000))
      throw new HttpException(
        'Muitas requisições em pouco tempo. Aguarde um minuto e tente de novo.',
        HttpStatus.TOO_MANY_REQUESTS,
      )
    }
    next()
  }
}
