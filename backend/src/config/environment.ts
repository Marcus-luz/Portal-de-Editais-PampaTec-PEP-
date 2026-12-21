/** Valores de exemplo ou de versões antigas: conhecidos, não protegem nada. */
const SEGREDOS_CONHECIDOS = ['replace-with-a-long-random-secret', 'development-only-change-me']
const TAMANHO_MINIMO_DO_SEGREDO = 32

/**
 * Segredo que assina os tokens de sessão. A API não inicia sem um segredo
 * próprio e longo, em qualquer ambiente: com o valor de exemplo, qualquer
 * pessoa que leia o repositório fabricaria uma sessão válida.
 */
export function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET ?? ''

  if (secret.length < TAMANHO_MINIMO_DO_SEGREDO || SEGREDOS_CONHECIDOS.includes(secret)) {
    throw new Error(
      `JWT_SECRET ausente, com menos de ${TAMANHO_MINIMO_DO_SEGREDO} caracteres ou igual ao valor de exemplo. ` +
        'Gere um com: node -e "console.log(require(\'crypto\').randomBytes(48).toString(\'base64url\'))"',
    )
  }
  return secret
}

/**
 * Cookie só por HTTPS. Em produção é o padrão; `COOKIE_SECURE=false`
 * desliga para uso local em HTTP.
 */
export function cookieSecure(): boolean {
  const valor = process.env.COOKIE_SECURE
  if (valor === 'true') return true
  if (valor === 'false') return false
  return process.env.NODE_ENV === 'production'
}

/** Origens do navegador autorizadas a chamar a API (CORS e escrita). */
export function origensDoFront(): string[] {
  return (process.env.FRONTEND_ORIGIN ?? 'http://localhost:4173')
    .split(',')
    .map((origem) => origem.trim())
    .filter(Boolean)
}

function inteiroNaoNegativo(nome: string, padrao: number): number {
  const valor = Number(process.env[nome] ?? padrao)
  return Number.isInteger(valor) && valor >= 0 ? valor : padrao
}

/**
 * Quantos proxies ficam entre o navegador e a API (0 = acesso direto).
 * Define de qual posição do cabeçalho X-Forwarded-For sai o endereço real.
 */
export function saltosDeProxy(): number {
  return inteiroNaoNegativo('TRUST_PROXY', 0)
}

/** Requisições por minuto aceitas de um mesmo endereço; 0 desliga. */
export function limiteDeRequisicoesPorMinuto(): number {
  return inteiroNaoNegativo('LIMITE_REQUISICOES_POR_MINUTO', 600)
}

/** Manifestações que um mesmo usuário pode registrar em cada edital; 0 desliga. */
export function limiteDeManifestacoesPorEdital(): number {
  return inteiroNaoNegativo('LIMITE_MANIFESTACOES_POR_EDITAL', 10)
}

function requiredGoogleEnvironment(name: string): string {
  const value = process.env[name]
  if (!value) throw new Error(`${name} is required for Google authentication`)
  return value
}

/** Endereço do front, para os redirecionamentos do login com Google. */
export function frontendUrl(): string {
  return process.env.FRONTEND_URL ?? 'http://localhost:4173'
}

export function googleOAuthConfig() {
  return {
    clientId: requiredGoogleEnvironment('GOOGLE_CLIENT_ID'),
    clientSecret: requiredGoogleEnvironment('GOOGLE_CLIENT_SECRET'),
    callbackUrl: requiredGoogleEnvironment('GOOGLE_CALLBACK_URL'),
    frontendUrl: frontendUrl(),
  }
}
