import { SetMetadata } from '@nestjs/common'
import type { TipoUsuario } from '../database/enums'

export const ROLES_KEY = 'roles'

/**
 * Restringe a rota (ou o controller) aos papéis informados.
 * Use com `@UseGuards(JwtAuthGuard, RolesGuard)`, nessa ordem.
 */
export const Roles = (...roles: TipoUsuario[]) => SetMetadata(ROLES_KEY, roles)
