import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import type { TipoUsuario } from '../database/enums'
import type { AuthenticatedRequest } from './jwt-auth.guard'
import { ROLES_KEY } from './roles.decorator'

/** Verifica o papel do usuário já autenticado pelo `JwtAuthGuard`. */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride<TipoUsuario[] | undefined>(
      ROLES_KEY,
      [context.getHandler(), context.getClass()],
    )
    if (!roles || roles.length === 0) {
      return true
    }

    const { user } = context.switchToHttp().getRequest<AuthenticatedRequest>()
    if (!user || !roles.includes(user.role)) {
      throw new ForbiddenException('Acesso não permitido para o seu perfil.')
    }
    return true
  }
}
