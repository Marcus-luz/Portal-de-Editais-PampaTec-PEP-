import { ServiceUnavailableException } from '@nestjs/common'
import { hashSync } from 'bcryptjs'
import { tmpdir } from 'node:os'
import { monitorEventLoopDelay } from 'node:perf_hooks'
import { MAX_VERIFICACOES_PENDENTES, VerificadorDeSenha } from './verificador-de-senha.service'

describe('VerificadorDeSenha', () => {
  let verificador: VerificadorDeSenha
  const hash = hashSync('senha-correta', 10)

  beforeEach(() => {
    verificador = new VerificadorDeSenha()
  })
  afterEach(() => verificador.onModuleDestroy())

  it('confere a senha contra o hash', async () => {
    expect(await verificador.conferir('senha-correta', hash)).toBe(true)
    expect(await verificador.conferir('senha-errada', hash)).toBe(false)
  })

  it('hash malformado não confere e não derruba o serviço', async () => {
    expect(await verificador.conferir('senha', 'isto-não-é-um-hash')).toBe(false)
    expect(await verificador.conferir('senha-correta', hash)).toBe(true)
  })

  it('muitos logins simultâneos não travam o fluxo principal', async () => {
    const atraso = monitorEventLoopDelay({ resolution: 5 })
    atraso.enable()
    const resultados = await Promise.all(
      Array.from({ length: 30 }, (_, i) => verificador.conferir(i % 2 ? 'senha-correta' : 'x', hash)),
    )
    atraso.disable()

    expect(resultados.filter(Boolean)).toHaveLength(15)
    // No fluxo principal, cada verificação o ocupava por dezenas de
    // milissegundos e 30 delas somavam mais de um segundo.
    expect(atraso.max / 1e6).toBeLessThan(200)
  })

  it('recusa novas verificações quando a fila está cheia', async () => {
    const emEspera = Array.from({ length: MAX_VERIFICACOES_PENDENTES }, () =>
      verificador.conferir('x', hash),
    )
    expect(() => verificador.conferir('x', hash)).toThrow('Muitos acessos')
    await Promise.all(emEspera)
  })

  it('ao encerrar, quem aguardava recebe 503, e não "senha errada"', async () => {
    const emEspera = Array.from({ length: 20 }, () => verificador.conferir('senha-correta', hash))
    const desfechos = Promise.allSettled(emEspera)
    await verificador.onModuleDestroy()

    for (const desfecho of await desfechos) {
      // As que já tinham terminado conferem; nenhuma vira "não confere".
      if (desfecho.status === 'fulfilled') expect(desfecho.value).toBe(true)
      else expect(desfecho.reason).toBeInstanceOf(ServiceUnavailableException)
    }
    expect(() => verificador.conferir('x', hash)).toThrow(ServiceUnavailableException)
  })

  it('funciona com a API iniciada de qualquer pasta', async () => {
    const pasta = process.cwd()
    process.chdir(tmpdir())
    try {
      const outro = new VerificadorDeSenha()
      expect(await outro.conferir('senha-correta', hash)).toBe(true)
      await outro.onModuleDestroy()
    } finally {
      process.chdir(pasta)
    }
  })
})
