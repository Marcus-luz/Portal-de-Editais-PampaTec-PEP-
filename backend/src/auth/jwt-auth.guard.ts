import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common'
import type { Request } from 'express'
import { AUTH_COOKIE_NAME } from './auth.constants'
import { AuthService } from './auth.service'
import type { AuthUser } from './auth.types'

export interface AuthenticatedRequest extends Request {
  user: AuthUser
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private readonly authService: AuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>()
    const token = request.cookies?.[AUTH_COOKIE_NAME] as string | undefined

    if (!token) {
      throw new UnauthorizedException('Autenticação necessária.')
    }

    request.user = await this.authService.verifyToken(token)
    return true
  }
}
