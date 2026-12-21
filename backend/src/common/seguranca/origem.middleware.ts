import { ForbiddenException } from '@nestjs/common'
import type { NextFunction, Request, Response } from 'express'
import { origensDoFront } from '../../config/environment'

const SOMENTE_LEITURA = ['GET', 'HEAD', 'OPTIONS']
/** Valores de `Sec-Fetch-Site` de uma requisição que não veio de outro site. */
const MESMO_SITE = ['same-origin', 'same-site', 'none']

/**
 * Recusa operações que alteram dados quando o navegador informa que a
 * requisição veio de outro site. O cookie de sessão vai junto em um
 * formulário enviado por uma página de terceiros; a origem, não.
 *
 * Requisição sem `Origin` e sem `Sec-Fetch-Site` não vem de navegador
 * (script, teste, outro servidor) e não carrega o cookie de ninguém.
 */
export function conferirOrigem(request: Request, _response: Response, next: NextFunction): void {
  if (SOMENTE_LEITURA.includes(request.method)) return next()

  const origem = request.headers.origin
  const site = request.headers['sec-fetch-site']
  const permitida =
    origem !== undefined
      ? origensDoFront().includes(origem)
      : typeof site !== 'string' || MESMO_SITE.includes(site)

  if (!permitida) throw new ForbiddenException('Origem da requisição não autorizada.')
  next()
}
