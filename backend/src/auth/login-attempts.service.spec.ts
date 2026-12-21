import { HttpException } from '@nestjs/common'
import {
  JANELA_MS,
  LoginAttemptsService,
  MAX_FALHAS_POR_CONTA,
  MAX_FALHAS_POR_ENDERECO,
  redeDeOrigem,
} from './login-attempts.service'

describe('LoginAttemptsService', () => {
  let service: LoginAttemptsService
  const errar = (vezes: number, endereco = '10.0.0.1', email = 'ana@exemplo.com', agora = 0) => {
    for (let i = 0; i < vezes; i++) service.registerFailure(endereco, email, agora)
  }

  beforeEach(() => {
    service = new LoginAttemptsService()
  })

  it('permite até o limite e bloqueia com 429 a partir dele', () => {
    errar(MAX_FALHAS_POR_CONTA - 1)
    expect(() => service.assertAllowed('10.0.0.1', 'ana@exemplo.com', 0)).not.toThrow()

    errar(1)
    try {
      service.assertAllowed('10.0.0.1', 'ana@exemplo.com', 0)
      expect.unreachable('deveria bloquear')
    } catch (erro) {
      expect(erro).toBeInstanceOf(HttpException)
      expect((erro as HttpException).getStatus()).toBe(429)
    }
  })

  it('trata o e-mail sem diferenciar maiúsculas e espaços', () => {
    errar(MAX_FALHAS_POR_CONTA, '10.0.0.1', 'ana@exemplo.com')
    expect(() => service.assertAllowed('10.0.0.1', '  ANA@Exemplo.com ', 0)).toThrow(HttpException)
  })

  it('não bloqueia a mesma conta vinda de outro endereço', () => {
    errar(MAX_FALHAS_POR_CONTA, '10.0.0.1')
    expect(() => service.assertAllowed('10.0.0.2', 'ana@exemplo.com', 0)).not.toThrow()
  })

  it('libera de novo quando a janela termina', () => {
    errar(MAX_FALHAS_POR_CONTA)
    expect(() => service.assertAllowed('10.0.0.1', 'ana@exemplo.com', JANELA_MS - 1)).toThrow(HttpException)
    expect(() => service.assertAllowed('10.0.0.1', 'ana@exemplo.com', JANELA_MS)).not.toThrow()
  })

  it('login correto zera a contagem da conta', () => {
    errar(MAX_FALHAS_POR_CONTA - 1)
    service.registerSuccess('10.0.0.1', 'ana@exemplo.com')
    errar(MAX_FALHAS_POR_CONTA - 1)
    expect(() => service.assertAllowed('10.0.0.1', 'ana@exemplo.com', 0)).not.toThrow()
  })

  it('conta a tentativa ao abrir: simultâneas não passam do limite', () => {
    // Nenhuma das requisições terminou de conferir a senha ainda.
    for (let i = 0; i < MAX_FALHAS_POR_CONTA; i++) service.beginAttempt('10.0.0.1', 'ana@exemplo.com', 0)
    expect(() => service.beginAttempt('10.0.0.1', 'ana@exemplo.com', 0)).toThrow(HttpException)
  })

  it('login correto e erro que não é de senha não consomem tentativas', () => {
    for (let i = 0; i < MAX_FALHAS_POR_ENDERECO * 2; i++) {
      service.beginAttempt('10.0.0.1', 'ana@exemplo.com', 0)
      if (i % 2 === 0) service.registerSuccess('10.0.0.1', 'ana@exemplo.com')
      else service.cancelAttempt('10.0.0.1', 'ana@exemplo.com')
    }
    expect(() => service.assertAllowed('10.0.0.1', 'outra@exemplo.com', 0)).not.toThrow()
  })

  it('em IPv6 conta pelo prefixo /64; IPv4 mapeado vale como IPv4', () => {
    expect(redeDeOrigem('2001:db8:0:1::abcd')).toBe('2001:db8:0:1::/64')
    expect(redeDeOrigem('2001:0db8:0000:0001:aaaa:bbbb:cccc:dddd')).toBe('2001:db8:0:1::/64')
    expect(redeDeOrigem('::1')).toBe('0:0:0:0::/64')
    expect(redeDeOrigem('::ffff:10.0.0.1')).toBe('10.0.0.1')
    expect(redeDeOrigem('10.0.0.1')).toBe('10.0.0.1')

    errar(MAX_FALHAS_POR_CONTA, '2001:db8:0:1::1')
    expect(() => service.assertAllowed('2001:db8:0:1:ffff::2', 'ana@exemplo.com', 0)).toThrow(HttpException)
    expect(() => service.assertAllowed('2001:db8:0:2::1', 'ana@exemplo.com', 0)).not.toThrow()
  })

  it('bloqueia o endereço que tenta muitos e-mails diferentes', () => {
    for (let i = 0; i < MAX_FALHAS_POR_ENDERECO; i++) {
      service.registerFailure('10.0.0.1', `pessoa${i}@exemplo.com`, 0)
    }
    expect(() => service.assertAllowed('10.0.0.1', 'nunca-tentado@exemplo.com', 0)).toThrow(HttpException)
    expect(() => service.assertAllowed('10.0.0.2', 'nunca-tentado@exemplo.com', 0)).not.toThrow()
  })
})
