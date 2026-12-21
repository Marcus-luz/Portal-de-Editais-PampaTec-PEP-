import {
  Injectable,
  Logger,
  OnModuleDestroy,
  ServiceUnavailableException,
} from '@nestjs/common'
import { createRequire } from 'node:module'
import { Worker } from 'node:worker_threads'

/** Processos auxiliares que conferem senhas ao mesmo tempo. */
const TRABALHADORES = 2
/** Verificações que podem aguardar a vez; acima disso o login é recusado. */
export const MAX_VERIFICACOES_PENDENTES = 100

/**
 * Caminho do bcryptjs resolvido a partir deste arquivo. O processo auxiliar
 * resolveria o módulo pela pasta de onde a API foi iniciada, e fora da pasta
 * do backend não o encontraria.
 */
const BCRYPT = createRequire(__filename).resolve('bcryptjs')

/** Código do processo auxiliar: recebe senha e hash, devolve se conferem. */
const CODIGO = `
const { parentPort, workerData } = require('node:worker_threads')
const { compareSync } = require(workerData.bcrypt)
parentPort.on('message', ({ id, senha, hash }) => {
  let confere = false
  try { confere = compareSync(senha, hash) } catch { confere = false }
  parentPort.postMessage({ id, confere })
})
`

interface Pendente {
  resolve: (confere: boolean) => void
  reject: (erro: Error) => void
}

interface Trabalhador {
  worker: Worker
  pendentes: Map<number, Pendente>
}

const indisponivel = () =>
  new ServiceUnavailableException(
    'Não foi possível conferir a senha agora. Aguarde alguns segundos e tente de novo.',
  )

/**
 * Confere senhas fora do fluxo principal da API. O cálculo do bcrypt é
 * pesado de propósito; feito no fluxo principal, muitos logins simultâneos
 * deixavam lentas todas as outras requisições.
 *
 * Se um processo auxiliar falhar, quem aguardava recebe 503 (e não "senha
 * errada", que contaria como tentativa de login) e o erro vai para o log.
 */
@Injectable()
export class VerificadorDeSenha implements OnModuleDestroy {
  private readonly logger = new Logger(VerificadorDeSenha.name)
  private readonly trabalhadores: Trabalhador[] = []
  private proximoId = 0
  private encerrado = false

  conferir(senha: string, hash: string): Promise<boolean> {
    if (this.encerrado) throw indisponivel()
    const pendentes = this.trabalhadores.reduce((soma, t) => soma + t.pendentes.size, 0)
    if (pendentes >= MAX_VERIFICACOES_PENDENTES) {
      throw new ServiceUnavailableException(
        'Muitos acessos ao mesmo tempo. Aguarde alguns segundos e tente de novo.',
      )
    }
    const trabalhador = this.menosOcupado()
    return new Promise((resolve, reject) => {
      const id = this.proximoId++
      trabalhador.pendentes.set(id, { resolve, reject })
      trabalhador.worker.postMessage({ id, senha, hash })
    })
  }

  async onModuleDestroy(): Promise<void> {
    this.encerrado = true
    await Promise.all(this.trabalhadores.splice(0).map((t) => this.encerrar(t)))
  }

  private menosOcupado(): Trabalhador {
    if (this.trabalhadores.length < TRABALHADORES) return this.criar()
    return this.trabalhadores.reduce((a, b) => (b.pendentes.size < a.pendentes.size ? b : a))
  }

  private criar(): Trabalhador {
    const trabalhador: Trabalhador = {
      // Sem as opções de linha de comando e sem as variáveis de ambiente da
      // API: o processo auxiliar só precisa do bcryptjs.
      worker: new Worker(CODIGO, {
        eval: true,
        execArgv: [],
        env: {},
        workerData: { bcrypt: BCRYPT },
      }),
      pendentes: new Map(),
    }
    trabalhador.worker.on('message', ({ id, confere }: { id: number; confere: boolean }) => {
      trabalhador.pendentes.get(id)?.resolve(confere)
      trabalhador.pendentes.delete(id)
    })
    // Processo auxiliar que cai (com erro ou sem) sai da lista; o próximo
    // login cria outro.
    trabalhador.worker.on('error', (erro) => {
      this.logger.error('O processo que confere senhas falhou.', erro.stack)
      void this.descartar(trabalhador)
    })
    trabalhador.worker.on('exit', () => void this.descartar(trabalhador))
    this.trabalhadores.push(trabalhador)
    return trabalhador
  }

  private descartar(trabalhador: Trabalhador): Promise<void> {
    const posicao = this.trabalhadores.indexOf(trabalhador)
    if (posicao >= 0) this.trabalhadores.splice(posicao, 1)
    return this.encerrar(trabalhador)
  }

  private async encerrar(trabalhador: Trabalhador): Promise<void> {
    for (const pendente of trabalhador.pendentes.values()) pendente.reject(indisponivel())
    trabalhador.pendentes.clear()
    await trabalhador.worker.terminate()
  }
}
