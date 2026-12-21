import { defineConfig } from 'vitest/config'

// Testes e2e: requisições HTTP reais contra a aplicação montada, em test/.
export default defineConfig({
  test: {
    globals: true,
    include: ['test/**/*.e2e-spec.ts'],
  },
})
