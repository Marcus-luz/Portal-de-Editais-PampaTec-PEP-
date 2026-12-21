import { BadGatewayException, Injectable, UnauthorizedException } from '@nestjs/common'
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { googleOAuthConfig } from '../config/environment'
import { UsersService } from '../users/users.service'
import { AuthService } from './auth.service'

interface GoogleTokenResponse {
  access_token?: string
  error?: string
  error_description?: string
}

interface GoogleUserInfo {
  sub: string
  email?: string
  email_verified?: boolean
  name?: string
}

@Injectable()
export class GoogleAuthService {
  constructor(
    private readonly usersService: UsersService,
    private readonly authService: AuthService,
  ) {}

  createAuthorizationRequest(): { state: string; url: string } {
    const config = googleOAuthConfig()
    const state = randomBytes(32).toString('base64url')
    const parameters = new URLSearchParams({
      client_id: config.clientId,
      redirect_uri: config.callbackUrl,
      response_type: 'code',
      scope: 'openid profile email',
      state,
      prompt: 'select_account',
    })

    return {
      state,
      url: `https://accounts.google.com/o/oauth2/v2/auth?${parameters.toString()}`,
    }
  }

  assertState(expected: string | undefined, received: string | undefined): void {
    if (!expected || !received) {
      throw new UnauthorizedException('Estado OAuth ausente.')
    }

    const digest = (value: string) => createHash('sha256').update(value).digest()
    if (!timingSafeEqual(digest(expected), digest(received))) {
      throw new UnauthorizedException('Estado OAuth inválido.')
    }
  }

  async authenticate(code: string) {
    const token = await this.exchangeCode(code)
    const profile = await this.fetchUserInfo(token)

    if (!profile.email || profile.email_verified !== true) {
      throw new UnauthorizedException('A conta Google precisa ter um e-mail verificado.')
    }

    const user = await this.usersService.findOrCreateGoogleUser({
      googleSub: profile.sub,
      email: profile.email,
      name: profile.name ?? profile.email,
    })

    return this.authService.createSession(user)
  }

  private async exchangeCode(code: string): Promise<string> {
    const config = googleOAuthConfig()
    const response = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: config.clientId,
        client_secret: config.clientSecret,
        code,
        grant_type: 'authorization_code',
        redirect_uri: config.callbackUrl,
      }),
    })
    const body = (await response.json()) as GoogleTokenResponse

    if (!response.ok || !body.access_token) {
      throw new BadGatewayException(body.error_description ?? body.error ?? 'Falha ao autenticar com Google.')
    }
    return body.access_token
  }

  private async fetchUserInfo(accessToken: string): Promise<GoogleUserInfo> {
    const response = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` },
    })
    if (!response.ok) {
      throw new BadGatewayException('Não foi possível obter o perfil Google.')
    }
    return (await response.json()) as GoogleUserInfo
  }
}
