import { Injectable, UnauthorizedException } from '@nestjs/common'
import { JwtService } from '@nestjs/jwt'
import { hashSync } from 'bcryptjs'
import type { Usuario } from '../database/entities/usuario.entity'
import { TipoUsuario } from '../database/enums'
import { UsersService } from '../users/users.service'
import type { LoginDto } from './dto/login.dto'
import type { AuthUser, JwtPayload } from './auth.types'
import { VerificadorDeSenha } from './verificador-de-senha.service'

type SessionUser = Pick<Usuario, 'id' | 'email' | 'nome' | 'tipoUsuario'>

/**
 * Hash usado quando não há senha para comparar (e-mail inexistente ou conta
 * só do Google). A comparação é feita mesmo assim, para que o tempo de
 * resposta não revele se o e-mail está cadastrado.
 */
const HASH_SEM_CONTA = hashSync('sem-conta', 10)

@Injectable()
export class AuthService {
  constructor(
    private readonly jwtService: JwtService,
    private readonly usersService: UsersService,
    private readonly verificador: VerificadorDeSenha,
  ) {}

  async login(credentials: LoginDto): Promise<{
    user: AuthUser
    accessToken: string
  }> {
    const storedUser = await this.usersService.findActiveByEmail(credentials.email)
    // Contas criadas pelo Google não têm senha e só entram pelo Google.
    const senhaHash = storedUser?.senhaHash ?? null
    const confere = await this.verificador.conferir(
      credentials.password,
      senhaHash ?? HASH_SEM_CONTA,
    )
    const validPassword = senhaHash !== null && confere

    if (!storedUser || !validPassword) {
      throw new UnauthorizedException('E-mail ou senha inválidos.')
    }

    return this.createSession(storedUser)
  }

  async createSession(storedUser: SessionUser): Promise<{
    user: AuthUser
    accessToken: string
  }> {
    const user: AuthUser = {
      id: storedUser.id,
      email: storedUser.email,
      name: storedUser.nome,
      role: storedUser.tipoUsuario,
    }
    const payload: JwtPayload = {
      sub: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
    }

    return { user, accessToken: await this.jwtService.signAsync(payload) }
  }

  async verifyToken(token: string): Promise<AuthUser> {
    let payload: JwtPayload
    try {
      payload = await this.jwtService.verifyAsync<JwtPayload>(token)
    } catch {
      throw new UnauthorizedException('Sessão inválida ou expirada.')
    }

    // Tokens emitidos antes da inclusão do papel deixam de valer.
    if (!Object.values(TipoUsuario).includes(payload.role)) {
      throw new UnauthorizedException('Sessão inválida ou expirada.')
    }

    // O token só identifica o usuário. O papel vem do banco a cada
    // requisição: promoção, rebaixamento e desativação valem na hora, sem
    // esperar o token vencer, e um papel escrito no token não concede nada.
    const usuario = await this.usersService.findActiveById(payload.sub)
    if (!usuario) {
      throw new UnauthorizedException('Sessão inválida ou expirada.')
    }

    return {
      id: usuario.id,
      email: usuario.email,
      name: usuario.nome,
      role: usuario.tipoUsuario,
    }
  }
}
