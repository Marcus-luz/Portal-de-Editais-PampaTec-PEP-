import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Query,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common'
import type { Request, Response } from 'express'
import { frontendUrl } from '../config/environment'
import {
  AUTH_COOKIE_NAME,
  GOOGLE_STATE_COOKIE_NAME,
  authCookieOptions,
  googleStateCookieOptions,
} from './auth.constants'
import { AuthService } from './auth.service'
import { LoginDto } from './dto/login.dto'
import { JwtAuthGuard, type AuthenticatedRequest } from './jwt-auth.guard'
import { GoogleAuthService } from './google-auth.service'
import { LoginAttemptsService } from './login-attempts.service'

@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly googleAuthService: GoogleAuthService,
    private readonly loginAttempts: LoginAttemptsService,
  ) {}

  @Post('login')
  @HttpCode(200)
  async login(
    @Body() credentials: LoginDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const origem = request.ip ?? 'desconhecida'
    // A tentativa é contada antes de conferir a senha: requisições
    // simultâneas não passam todas pela verificação do limite.
    this.loginAttempts.beginAttempt(origem, credentials.email)
    try {
      const { user, accessToken } = await this.authService.login(credentials)
      this.loginAttempts.registerSuccess(origem, credentials.email)
      response.cookie(AUTH_COOKIE_NAME, accessToken, authCookieOptions())
      return { user }
    } catch (erro) {
      // Senha errada mantém a contagem; outro tipo de erro não é tentativa.
      if (!(erro instanceof UnauthorizedException)) {
        this.loginAttempts.cancelAttempt(origem, credentials.email)
      }
      throw erro
    }
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  me(@Req() request: AuthenticatedRequest) {
    return { user: request.user }
  }

  @Post('logout')
  @HttpCode(204)
  logout(@Res({ passthrough: true }) response: Response): void {
    const { maxAge: _maxAge, ...options } = authCookieOptions()
    response.clearCookie(AUTH_COOKIE_NAME, options)
  }

  @Get('google')
  google(@Res() response: Response): void {
    try {
      const { state, url } = this.googleAuthService.createAuthorizationRequest()
      response.cookie(GOOGLE_STATE_COOKIE_NAME, state, googleStateCookieOptions())
      response.redirect(302, url)
    } catch {
      // Credenciais do Google ausentes: volta ao login com o aviso de falha.
      response.redirect(302, this.loginComErro())
    }
  }

  @Get('google/callback')
  async googleCallback(
    @Query('code') code: string | undefined,
    @Query('state') state: string | undefined,
    @Query('error') providerError: string | undefined,
    @Req() request: AuthenticatedRequest,
    @Res() response: Response,
  ): Promise<void> {
    const clearState = () => {
      const { maxAge: _maxAge, ...options } = googleStateCookieOptions()
      response.clearCookie(GOOGLE_STATE_COOKIE_NAME, options)
    }

    try {
      // Parâmetro repetido na URL chega como lista; só texto é aceito.
      if (providerError || typeof code !== 'string' || typeof state !== 'string') {
        throw new Error('Google authorization denied')
      }
      this.googleAuthService.assertState(
        request.cookies?.[GOOGLE_STATE_COOKIE_NAME] as string | undefined,
        state,
      )
      const { user: _user, accessToken } = await this.googleAuthService.authenticate(code)
      response.cookie(AUTH_COOKIE_NAME, accessToken, authCookieOptions())
      clearState()
      response.redirect(302, new URL('/', frontendUrl()).toString())
    } catch {
      clearState()
      response.redirect(302, this.loginComErro())
    }
  }

  private loginComErro(): string {
    const loginUrl = new URL('/login', frontendUrl())
    loginUrl.searchParams.set('error', 'google_auth_failed')
    return loginUrl.toString()
  }
}
