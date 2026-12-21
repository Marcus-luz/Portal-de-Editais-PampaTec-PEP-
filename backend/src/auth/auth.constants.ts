import type { CookieOptions } from 'express'
import { cookieSecure } from '../config/environment'

export const AUTH_COOKIE_NAME = 'access_token'
export const AUTH_TOKEN_TTL_SECONDS = 8 * 60 * 60
export const GOOGLE_STATE_COOKIE_NAME = 'google_oauth_state'
export const GOOGLE_STATE_TTL_SECONDS = 10 * 60

export function authCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    secure: cookieSecure(),
    sameSite: 'lax',
    path: '/',
    maxAge: AUTH_TOKEN_TTL_SECONDS * 1000,
  }
}

export function googleStateCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    secure: cookieSecure(),
    sameSite: 'lax',
    path: '/auth/google',
    maxAge: GOOGLE_STATE_TTL_SECONDS * 1000,
  }
}
