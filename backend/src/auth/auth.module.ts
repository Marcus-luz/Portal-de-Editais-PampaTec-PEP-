import { Module } from '@nestjs/common'
import { JwtModule } from '@nestjs/jwt'
import { getJwtSecret } from '../config/environment'
import { UsersModule } from '../users/users.module'
import { AUTH_TOKEN_TTL_SECONDS } from './auth.constants'
import { AuthController } from './auth.controller'
import { AuthService } from './auth.service'
import { JwtAuthGuard } from './jwt-auth.guard'
import { LoginAttemptsService } from './login-attempts.service'
import { GoogleAuthService } from './google-auth.service'
import { RolesGuard } from './roles.guard'
import { VerificadorDeSenha } from './verificador-de-senha.service'

@Module({
  imports: [
    UsersModule,
    JwtModule.register({
      secret: getJwtSecret(),
      signOptions: { expiresIn: AUTH_TOKEN_TTL_SECONDS },
    }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    GoogleAuthService,
    JwtAuthGuard,
    LoginAttemptsService,
    RolesGuard,
    VerificadorDeSenha,
  ],
  // Outros módulos importam o AuthModule para proteger suas rotas.
  exports: [AuthService, JwtAuthGuard, RolesGuard],
})
export class AuthModule {}
