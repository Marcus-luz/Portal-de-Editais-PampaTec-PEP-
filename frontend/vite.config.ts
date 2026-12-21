import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Os mesmos cabeçalhos do server.mjs, que entrega o front no Docker.
const cabecalhosDeSeguranca = {
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy': "frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
}

export default defineConfig({
  plugins: [react()],
  server: { headers: cabecalhosDeSeguranca },
  preview: { headers: cabecalhosDeSeguranca },
})
