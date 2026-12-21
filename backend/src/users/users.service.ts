import { Injectable, UnauthorizedException } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { isUUID } from 'class-validator'
import { QueryFailedError, Repository } from 'typeorm'
import { Usuario } from '../database/entities/usuario.entity'
import { semInvisiveis } from '../common/texto'
import { TipoUsuario } from '../database/enums'

export interface GoogleProfile {
  googleSub: string
  email: string
  name: string
}

/** Acesso à tabela `usuario`, usada pelo login por senha e pelo Google. */
@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(Usuario)
    private readonly usuarios: Repository<Usuario>,
  ) {}

  findActiveByEmail(email: string): Promise<Usuario | null> {
    return this.usuarios.findOne({
      where: { email: normalizeEmail(email), ativo: true },
    })
  }

  /** Usuário ativo da sessão; nulo se não existe mais ou foi desativado. */
  async findActiveById(id: unknown): Promise<Usuario | null> {
    // Id fora do formato não é de ninguém; consultá-lo faria o banco
    // recusar o tipo e a requisição terminaria em erro interno.
    if (typeof id !== 'string' || !isUUID(id)) return null
    return this.usuarios.findOne({ where: { id, ativo: true } })
  }

  /**
   * Localiza o usuário da conta Google ou cria um novo, como EMPREENDEDOR.
   * Uma conta existente só é vinculada pelo e-mail se ainda não tiver outra
   * conta Google; os demais dados dela não são alterados.
   */
  async findOrCreateGoogleUser(profile: GoogleProfile, repetir = true): Promise<Usuario> {
    const email = normalizeEmail(profile.email)
    const existing =
      (await this.usuarios.findOne({ where: { googleSub: profile.googleSub } })) ??
      (await this.usuarios.findOne({ where: { email } }))

    if (!existing) {
      try {
        return await this.usuarios.save(
          this.usuarios.create({
            // O nome vem de fora e aparece para o gestor: sem invisíveis.
            nome: semInvisiveis(profile.name).trim() || email,
            email,
            senhaHash: null,
            googleSub: profile.googleSub,
            tipoUsuario: TipoUsuario.EMPREENDEDOR,
            ativo: true,
          }),
        )
      } catch (erro) {
        // Dois primeiros logins simultâneos da mesma conta: o outro criou o
        // usuário entre a consulta e a gravação. Vale o que já foi criado.
        if (repetir && violacaoDeUnicidade(erro)) {
          return this.findOrCreateGoogleUser(profile, false)
        }
        throw erro
      }
    }

    if (!existing.ativo) {
      throw new UnauthorizedException('Usuário inativo.')
    }
    if (existing.googleSub === profile.googleSub) {
      return existing
    }
    if (existing.googleSub) {
      throw new UnauthorizedException(
        'Este e-mail já está vinculado a outra conta Google.',
      )
    }

    existing.googleSub = profile.googleSub
    return this.usuarios.save(existing)
  }
}

/** Código do PostgreSQL para valor repetido em coluna única. */
function violacaoDeUnicidade(erro: unknown): boolean {
  return (
    erro instanceof QueryFailedError &&
    (erro.driverError as { code?: string } | undefined)?.code === '23505'
  )
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase()
}
