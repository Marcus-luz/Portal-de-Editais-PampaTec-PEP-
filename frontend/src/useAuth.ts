import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useState } from 'react'
import { getAuthenticatedUser, login as loginRequest, logout as logoutRequest, type AuthUser, type LoginCredentials } from './auth'

export function useAuth() {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [loading, setLoading] = useState(true)
  // O que um usuário consultou não pode aparecer para o próximo que entrar
  // na mesma aba: as consultas em memória são descartadas ao entrar e ao sair.
  const queryClient = useQueryClient()

  useEffect(() => {
    getAuthenticatedUser().then(setUser).catch(() => setUser(null)).finally(() => setLoading(false))
  }, [])

  const login = useCallback(async (credentials: LoginCredentials) => {
    const autenticado = await loginRequest(credentials)
    queryClient.clear()
    setUser(autenticado)
  }, [queryClient])

  const logout = useCallback(async () => {
    try {
      await logoutRequest()
    } finally {
      // Mesmo que a API falhe, a tela deixa de mostrar os dados do usuário.
      queryClient.clear()
      setUser(null)
    }
  }, [queryClient])

  return { user, loading, login, logout }
}
