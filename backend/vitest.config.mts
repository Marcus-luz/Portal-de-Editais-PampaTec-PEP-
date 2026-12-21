import { defineConfig } from 'vitest/config'

// Testes unitários: arquivos *.spec.ts ao lado do código, em src/.
export default defineConfig({
  test: {
    globals: true,
    include: ['src/**/*.spec.ts'],
  },
})
