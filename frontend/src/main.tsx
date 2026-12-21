import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter } from 'react-router-dom'
import { api } from './api'
import App from './App'
import { criarQueryClient } from './queryClient'
import './styles.css'

const endereco = new URL(window.location.href)

// O atalho publicado pelo Docker usa 127.0.0.1, mas a API local espera localhost.
if (endereco.origin === 'http://127.0.0.1:4173' && api.defaults.baseURL === 'http://localhost:3000') {
  endereco.hostname = 'localhost'
  window.location.replace(endereco.href)
} else {
  const queryClient = criarQueryClient()
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter><App /></BrowserRouter>
      </QueryClientProvider>
    </StrictMode>,
  )
}
