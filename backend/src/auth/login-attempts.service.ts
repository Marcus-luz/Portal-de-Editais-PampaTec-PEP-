import { HttpException, HttpStatus, Injectable } from '@nestjs/common'
import { redeDeOrigem } from '../common/rede-de-origem'

export { redeDeOrigem }

/** Falhas permitidas para o mesmo e-mail vindo do mesmo endereço. */
export const MAX_FALHAS_POR_CONTA = 5
/** Falhas permitidas para um mesmo endereço, somando todos os e-mails. */
export const MAX_FALHAS_POR_ENDERECO = 30
/** Janela de contagem e tempo de espera depois de atingir o limite. */
export const JANELA_MS = 15 * 60 * 1000


interface Contador {
  falhas: number
  expiraEm: number
}

/**
 * Limita tentativas de login com senha errada (força bruta). A contagem fica
 * em memória: vale por instância da API e zera quando ela reinicia.
 *
 * A chave por conta inclui o endereço de origem para que um terceiro não
 * consiga bloquear o acesso de outra pessoa errando a senha dela.
 */
@Injectable()
export class LoginAttemptsService {
  private readonly contadores = new Map<string, Contador>()

  /** Lança 429 se a origem já esgotou as tentativas. */
  assertAllowed(endereco: string, email: string, agora = Date.now()): void {
    const [conta, origem] = this.chaves(endereco, email)
    if (
      this.falhas(conta, agora) >= MAX_FALHAS_POR_CONTA ||
      this.falhas(origem, agora) >= MAX_FALHAS_POR_ENDERECO
    ) {
      throw new HttpException(
        'Muitas tentativas de login. Aguarde alguns minutos e tente de novo.',
        HttpStatus.TOO_MANY_REQUESTS,
      )
    }
  }

  registerFailure(endereco: string, email: string, agora = Date.now()): void {
    if (this.contadores.size > 10_000) this.limpar(agora)
    for (const chave of this.chaves(endereco, email)) {
      const atual = this.contadores.get(chave)
      if (atual && atual.expiraEm > agora) atual.falhas += 1
      else this.contadores.set(chave, { falhas: 1, expiraEm: agora + JANELA_MS })
    }
  }

  /**
   * Abre uma tentativa de login: lança 429 se o limite já foi atingido e, se
   * não, já a conta como falha. Quem chama desfaz a contagem com
   * `registerSuccess` (senha correta) ou `cancelAttempt` (erro que não é de
   * senha). Contar antes impede que várias requisições simultâneas passem
   * juntas pela verificação.
   */
  beginAttempt(endereco: string, email: string, agora = Date.now()): void {
    this.assertAllowed(endereco, email, agora)
    this.registerFailure(endereco, email, agora)
  }

  /** Desfaz a contagem de uma tentativa que não chegou a conferir a senha. */
  cancelAttempt(endereco: string, email: string): void {
    for (const chave of this.chaves(endereco, email)) this.descontar(chave)
  }

  /**
   * Login correto zera a contagem da conta e desconta a tentativa aberta do
   * endereço (as falhas anteriores do endereço continuam).
   */
  registerSuccess(endereco: string, email: string): void {
    const [conta, origem] = this.chaves(endereco, email)
    this.contadores.delete(conta)
    this.descontar(origem)
  }

  private descontar(chave: string): void {
    const contador = this.contadores.get(chave)
    if (contador && contador.falhas > 0) contador.falhas -= 1
  }

  private chaves(endereco: string, email: string): [string, string] {
    const rede = redeDeOrigem(endereco)
    return [`conta:${rede}|${String(email).trim().toLowerCase()}`, `origem:${rede}`]
  }

  private falhas(chave: string, agora: number): number {
    const contador = this.contadores.get(chave)
    return contador && contador.expiraEm > agora ? contador.falhas : 0
  }

  private limpar(agora: number): void {
    for (const [chave, contador] of this.contadores) {
      if (contador.expiraEm <= agora) this.contadores.delete(chave)
    }
  }
}
