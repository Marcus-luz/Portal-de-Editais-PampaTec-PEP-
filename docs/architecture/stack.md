# Stack tecnológica

> **Status:** Validada para a fundação técnica em 2026-11-02

| Tecnologia | Versão adotada |
| --- | --- |
| Node.js (imagem) | 24.22.1-bookworm-slim |
| React / React DOM | 19.3.1 |
| Vite | 8.3.5 |
| `@vitejs/plugin-react` | 6.1.2 |
| NestJS | 12.3.2 |
| `@nestjs/typeorm` | 12.0.2 |
| TypeORM | 1.1.1 |
| PostgreSQL (imagem) | 18.6-trixie |
| Redis (imagem) | 8.10.2-alpine3.23 |

As dependências JavaScript foram resolvidas por `npm` e estão fixadas nos respectivos `package-lock.json`. NestJS foi atualizado de 12.2.0 (referência) para 12.3.2, uma atualização compatível de manutenção que corrige a vulnerabilidade alta transitiva de `multer` no adaptador Express. A combinação de `@nestjs/schematics@12.0.2` e TypeScript 5.9.3 exigia TypeScript 6 como peer dependency; como scaffolding não é requisito de execução nem de compilação desta aplicação, a dependência foi omitida em vez de usar `--force` ou uma árvore com peer dependency inválida.
