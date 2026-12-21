import { Injectable, NotFoundException } from '@nestjs/common'
import { randomUUID } from 'node:crypto'
import { createReadStream, existsSync, type ReadStream } from 'node:fs'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { join, resolve, sep } from 'node:path'

/**
 * Guarda os arquivos das propostas em disco, na pasta `UPLOAD_DIR`
 * (padrão: `uploads`). O nome em disco é gerado aqui; o nome original do
 * arquivo fica só no banco.
 */
@Injectable()
export class ArmazenamentoService {
  private readonly base = resolve(process.env.UPLOAD_DIR ?? 'uploads')

  /** Grava o conteúdo e devolve o caminho relativo a guardar no banco. */
  async salvar(pasta: string, extensao: string, conteudo: Buffer): Promise<string> {
    const caminho = `${pasta}/${randomUUID()}${extensao}`
    await mkdir(join(this.base, pasta), { recursive: true })
    await writeFile(this.absoluto(caminho), conteudo, { flag: 'wx' })
    return caminho
  }

  abrir(caminho: string): ReadStream {
    const absoluto = this.absoluto(caminho)
    if (!existsSync(absoluto)) {
      throw new NotFoundException('Arquivo não encontrado.')
    }
    return createReadStream(absoluto)
  }

  async remover(caminho: string): Promise<void> {
    await rm(this.absoluto(caminho), { force: true })
  }

  private absoluto(caminho: string): string {
    const absoluto = resolve(this.base, caminho)
    if (!absoluto.startsWith(this.base + sep)) {
      throw new NotFoundException('Arquivo não encontrado.')
    }
    return absoluto
  }
}
