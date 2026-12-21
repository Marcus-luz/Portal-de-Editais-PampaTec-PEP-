import type { TipoUsuario } from '../database/enums'

export interface AuthUser {
  id: string
  email: string
  name: string
  role: TipoUsuario
}

export interface JwtPayload {
  sub: string
  email: string
  name: string
  role: TipoUsuario
}
