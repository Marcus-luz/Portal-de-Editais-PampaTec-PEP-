import {
  cookieSecure,
  getJwtSecret,
  limiteDeRequisicoesPorMinuto,
  origensDoFront,
  saltosDeProxy,
} from './environment'

describe('configuração por variáveis de ambiente', () => {
  afterEach(() => vi.unstubAllEnvs())

  describe('JWT_SECRET', () => {
    it.each([
      ['ausente', undefined],
      ['vazio', ''],
      ['curto', 'segredo-curto'],
      ['o valor do arquivo de exemplo', 'replace-with-a-long-random-secret'],
      ['o valor fixo de versões antigas', 'development-only-change-me'],
    ])('a API não inicia com segredo %s, em qualquer ambiente', (_caso, valor) => {
      for (const ambiente of ['production', 'development', 'test']) {
        vi.stubEnv('NODE_ENV', ambiente)
        vi.stubEnv('JWT_SECRET', valor)
        expect(() => getJwtSecret()).toThrow('JWT_SECRET')
      }
    })

    it('aceita um segredo próprio com 32 caracteres ou mais', () => {
      const segredo = 'x'.repeat(16) + 'Zk3-9qLm' + 'y'.repeat(8)
      vi.stubEnv('JWT_SECRET', segredo)
      expect(getJwtSecret()).toBe(segredo)
    })
  })

  describe('COOKIE_SECURE', () => {
    it('vale o que foi configurado', () => {
      vi.stubEnv('NODE_ENV', 'production')
      vi.stubEnv('COOKIE_SECURE', 'false')
      expect(cookieSecure()).toBe(false)
      vi.stubEnv('NODE_ENV', 'development')
      vi.stubEnv('COOKIE_SECURE', 'true')
      expect(cookieSecure()).toBe(true)
    })

    it('sem configuração, é seguro em produção', () => {
      vi.stubEnv('COOKIE_SECURE', undefined)
      vi.stubEnv('NODE_ENV', 'production')
      expect(cookieSecure()).toBe(true)
      vi.stubEnv('NODE_ENV', 'development')
      expect(cookieSecure()).toBe(false)
    })
  })

  it('TRUST_PROXY: número de saltos, zero quando ausente ou inválido', () => {
    vi.stubEnv('TRUST_PROXY', undefined)
    expect(saltosDeProxy()).toBe(0)
    vi.stubEnv('TRUST_PROXY', '2')
    expect(saltosDeProxy()).toBe(2)
    // "true" confiaria em qualquer cabeçalho enviado pelo cliente.
    for (const invalido of ['true', '-1', '1.5', 'abc']) {
      vi.stubEnv('TRUST_PROXY', invalido)
      expect(saltosDeProxy()).toBe(0)
    }
  })

  it('LIMITE_REQUISICOES_POR_MINUTO: 600 por padrão, 0 desliga', () => {
    vi.stubEnv('LIMITE_REQUISICOES_POR_MINUTO', undefined)
    expect(limiteDeRequisicoesPorMinuto()).toBe(600)
    vi.stubEnv('LIMITE_REQUISICOES_POR_MINUTO', '0')
    expect(limiteDeRequisicoesPorMinuto()).toBe(0)
    vi.stubEnv('LIMITE_REQUISICOES_POR_MINUTO', 'muitas')
    expect(limiteDeRequisicoesPorMinuto()).toBe(600)
  })

  it('FRONTEND_ORIGIN aceita várias origens separadas por vírgula', () => {
    vi.stubEnv('FRONTEND_ORIGIN', ' https://a.exemplo , https://b.exemplo,')
    expect(origensDoFront()).toEqual(['https://a.exemplo', 'https://b.exemplo'])
  })
})
