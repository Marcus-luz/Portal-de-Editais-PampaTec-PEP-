# Evidências de validação — issue #2 (BACK — Estruturar API do sistema)

| Item | Valor |
| --- | --- |
| Data | 2026-11-11 (primeira validação em 2026-11-08) |
| Branch | `feat-back-estrutura-api-complemento`, integrada à `dev` em `656d63e` (banco #4, manifestação de interesse e login social) |
| Ambiente | Windows 11, Node.js 24.15.0, PostgreSQL 17.6 local (sem Docker) |
| Versões | NestJS 12.3.2, Express 5, TypeScript 5.9.3, TypeORM 1.1.1 |

## 1. Verificações automáticas

| Verificação | Comando (em `backend/`) | Resultado |
| --- | --- | --- |
| Instalação | `npm ci` | Concluída |
| Compilação | `npm run build` | Sem erros |
| Tipos (inclui testes) | `npm run typecheck` | Sem erros |
| Testes unitários | `npm test` | 6 de 6 |
| Testes e2e | `npm run test:e2e` | 7 de 7 |
| Vulnerabilidades | `npm audit` | 0 |
| Migrations | `migration:run` em banco vazio | 4 de 4, em ordem |

O projeto ainda não tem linter configurado; a verificação estática é o
`typecheck`.

### Unitários — `src/health/health.controller.spec.ts`

| Caso | Resultado |
| --- | --- |
| `/health` informa que a aplicação está no ar | ✅ |
| `/health/database` informa banco acessível | ✅ |
| `/health/database` lança 503 com banco inacessível | ✅ |

### E2E — `test/http.e2e-spec.ts` (sem banco)

Monta a aplicação com `CommonModule` e `HealthModule` (com o `HealthService`
substituído) e um controller de teste com DTO.

| Caso | Esperado | Resultado |
| --- | --- | --- |
| `GET /health` | 200 `{ "status": "ok" }` | ✅ |
| `GET /health/database` com banco fora | 503 no formato padrão | ✅ |
| Rota inexistente | 404 no formato padrão | ✅ |
| Corpo inválido | 400 com lista de mensagens | ✅ |
| Campo não declarado no DTO | 400 `property admin should not exist` | ✅ |
| Corpo válido | 201 | ✅ |
| Erro inesperado | 500 `Erro interno do servidor.`, sem o detalhe interno | ✅ |

### Unitários — `src/manifestacao/manifestacao.service.spec.ts`

Teste da manifestação de interesse, migrado de `@jest/globals` para vitest
(import e `jest.fn` → `vi.fn`), sem alterar os casos: 3 de 3 ✅.

## 2. Inicialização e requisições manuais

`npm run build` e `node --env-file=.env dist/main.js`, em um banco local vazio
com as quatro migrations aplicadas, um usuário e um edital de teste. O log
terminou em `Nest application successfully started`, com as rotas `/health`,
`/health/database`, `/auth/*`, `/manifestacoes` e `/editais` mapeadas.

| Requisição | Status | Resposta (resumida) |
| --- | --- | --- |
| `GET /health` | 200 | `{"status":"ok"}` |
| `GET /health/database` | 200 | `{"status":"ok"}` |
| `GET /rota-inexistente` | 404 | `{"statusCode":404,"message":"Cannot GET /rota-inexistente","error":"Not Found","path":"/rota-inexistente","timestamp":"..."}` |
| `POST /auth/login` `{"email":"nao-e-email","password":"1"}` | 400 | `"message":["Informe um e-mail válido.","A senha deve ter pelo menos 6 caracteres."]` |
| `POST /auth/login` com campo extra `admin` | 400 | `"message":["property admin should not exist"]` |
| `POST /auth/login` com usuário e senha válidos | 200 | `{"user":{"id":"...","email":"...","name":"..."}}` e cookie de sessão |
| `GET /auth/me` com o cookie | 200 | `{"user":{...}}` |
| `POST /auth/login` com senha errada | 401 | `"message":"E-mail ou senha inválidos."` |
| `GET /auth/me` sem cookie | 401 | `"message":"Autenticação necessária."` |
| `POST /auth/logout` | 204 | — |
| `GET /editais` | 200 | Lista com o edital ativo |
| `POST /manifestacoes` válida | 201 | Manifestação com `"status":"MANIFESTACAO_REGISTRADA"` |
| `POST /manifestacoes` com edital inexistente | 404 | `"message":"Edital com id \"...\" não encontrado."` |
| `POST /manifestacoes` sem campos obrigatórios e com campo extra | 400 | Lista de mensagens, incluindo `property extra should not exist` |

O login social (`GET /auth/google`) não foi validado: depende de credenciais
`GOOGLE_*` que não estavam configuradas no ambiente de teste. A verificação de
CORS (`OPTIONS /auth/login`, 204 com `Allow-Credentials: true`) foi feita na
primeira validação e o código não mudou desde então.

### Correções feitas na integração com a `dev`

Na `dev` em `656d63e`, `npm run build` falhava (`Duplicate identifier` em
`app.module.ts` e `main.ts`), `npm test` falhava (o script chamava `jest`, que
não estava instalado) e a API não iniciava
(`TypeError: (0 , cookie_parser_1.default) is not a function`). O merge
corrigiu:

- imports e `ValidationPipe` duplicados em `main.ts` e `app.module.ts`;
- `esModuleInterop` no `tsconfig.json`, exigido pelo import de `cookie-parser`;
- `database-options.ts` passou a registrar a entidade `User` e as entidades do
  modelo relacional, com as quatro migrations. As tabelas `users` e `usuario`
  coexistem; a unificação é decisão do grupo;
- o `name` da migration `ManifestacaoInicial` ganhou o timestamp, exigido pelo
  TypeORM;
- os testes passaram a rodar em vitest; o jest não carrega o NestJS 12 (ESM).

## 3. Critérios de aceite

| Critério | Situação | Evidência |
| --- | --- | --- |
| NestJS 11 e TypeScript 5 | ⚠️ TypeScript 5.9; NestJS 12.3, conforme o `stack.md` aprovado | O texto do critério precisa ser ajustado pelos gestores |
| Módulos, controladores e serviços | ✅ | `src/health/`, `src/common/`, `src/manifestacao/` e `backend/README.md` |
| API inicia sem erros | ✅ | Seção 2 |
| Rota de verificação de funcionamento | ✅ | `GET /health` e `GET /health/database` |
| Erros: rota inexistente e requisição inválida | ✅ | 404 e 400 nas seções 1 e 2 |
| Padrão para novos módulos | ✅ | `backend/README.md`, "Como criar um módulo" |
| Validada por requisições de teste | ✅ | Este documento |
| Revisão por outro integrante | ⏳ | Merge request para `dev` |

## Como reproduzir

```bash
cd backend
npm ci
npm run build && npm run typecheck
npm test
npm run test:e2e
cp .env.example .env    # ajustar DATABASE_* e JWT_SECRET
node --env-file=.env node_modules/typeorm/cli.js migration:run -d dist/database/data-source.js
node --env-file=.env dist/main.js
curl http://localhost:3000/health
```
