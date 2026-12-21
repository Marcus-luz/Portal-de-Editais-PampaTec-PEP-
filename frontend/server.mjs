import { createReadStream, existsSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, normalize } from 'node:path'

const root = join(process.cwd(), 'dist')
const contentTypes = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
}

// Os mesmos cabeçalhos estão no vite.config.ts, para `vite preview`.
const securityHeaders = {
  // O portal não pode ser exibido dentro de moldura de outro site.
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy': "frame-ancestors 'none'",
  // O navegador não tenta adivinhar o tipo do conteúdo.
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  // Publicado em HTTPS (HSTS=true), o navegador passa a usar só HTTPS.
  ...(process.env.HSTS === 'true'
    ? { 'Strict-Transport-Security': 'max-age=31536000; includeSubDomains' }
    : {}),
}

createServer((request, response) => {
  const requestPath = request.url?.split('?')[0] ?? '/'
  const safePath = normalize(requestPath).replace(/^(?:\.\.[/\\])+/, '')
  const candidate = join(root, safePath === '/' ? 'index.html' : safePath)
  const file = existsSync(candidate) ? candidate : join(root, 'index.html')

  response.writeHead(200, {
    'Content-Type': contentTypes[extname(file)] ?? 'application/octet-stream',
    ...securityHeaders,
  })
  createReadStream(file).pipe(response)
}).listen(4173, '0.0.0.0')
