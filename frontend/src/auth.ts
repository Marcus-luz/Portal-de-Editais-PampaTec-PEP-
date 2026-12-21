import axios from 'axios'
import { api } from './api'

export type UserRole = 'GESTOR' | 'AVALIADOR' | 'EMPREENDEDOR'
export interface AuthUser { id: string; email: string; name: string; role: UserRole }
export interface LoginCredentials { email: string; password: string }

export async function login(credentials: LoginCredentials): Promise<AuthUser> {
  const { data } = await api.post<{ user: AuthUser }>('/auth/login', credentials)
  return data.user
}

export async function getAuthenticatedUser(): Promise<AuthUser> {
  const { data } = await api.get<{ user: AuthUser }>('/auth/me')
  return data.user
}

export async function logout(): Promise<void> {
  await api.post('/auth/logout')
}

export function startGoogleLogin(): void {
  const apiUrl = api.defaults.baseURL ?? window.location.origin
  window.location.assign(new URL('/auth/google', apiUrl).toString())
}

export function authErrorMessage(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const message = error.response?.data?.message
    if (Array.isArray(message)) return message.join(', ')
    if (typeof message === 'string') return message
  }
  return 'Não foi possível entrar. Verifique seus dados e tente novamente.'
}
