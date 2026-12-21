/**
 * Origem usada nas contagens por endereço (login e limite de requisições).
 * Em IPv6 vale o prefixo /64: um mesmo cliente costuma dispor de um /64
 * inteiro e, contando endereço por endereço, nunca atingiria o limite.
 * IPv4 (inclusive o mapeado em IPv6) é usado como veio.
 */
export function redeDeOrigem(endereco: string): string {
  const mapeado = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(endereco)
  if (mapeado) return mapeado[1]
  if (!endereco.includes(':')) return endereco

  const [inicio, fim = ''] = endereco.toLowerCase().split('%')[0].split('::')
  const antes = inicio ? inicio.split(':') : []
  const depois = fim ? fim.split(':') : []
  const zeros = Array<string>(Math.max(0, 8 - antes.length - depois.length)).fill('0')
  const grupos = endereco.includes('::') ? [...antes, ...zeros, ...depois] : antes
  return grupos.slice(0, 4).map((grupo) => grupo.replace(/^0+(?=.)/, '')).join(':') + '::/64'
}
