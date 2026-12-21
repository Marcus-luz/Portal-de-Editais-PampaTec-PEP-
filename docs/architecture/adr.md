# Registro de Decisões Arquiteturais (ADR)

> **Status:** Aprovado
> **Escopo:** Decisões arquiteturais fundamentais da implantação inicial  
> **Data do registro inicial:** 2026-10-22  
> **Documentos relacionados:** [`overview.md`](overview.md) e [`stack.md`](stack.md)

## 1. Objetivo

Este documento mantém o índice dos **Architecture Decision Records (ADRs)** do projeto. Cada registro explica uma decisão relevante, o contexto que a motivou, suas justificativas e consequências. O propósito é preservar a rastreabilidade técnica sem repetir a descrição arquitetural do `overview.md` ou o inventário tecnológico do `stack.md`.

As decisões de base abaixo **já estão expressas no `overview.md` aprovado**. Entretanto, os registros individuais estão **propostos para revisão e aprovação formal**, para que a equipe valide também as justificativas e consequências documentadas.

## 2. Decisões arquiteturais iniciais

| ID       | Decisão                                                             | Status do registro | Documento                                                                              |
| -------- | ------------------------------------------------------------------- | ------------------ | -------------------------------------------------------------------------------------- |
| ADR-0001 | Adotar arquitetura cliente-servidor com API REST                    | Proposto           | [0001-arquitetura-cliente-servidor.md](decisions/0001-arquitetura-cliente-servidor.md) |
| ADR-0002 | Organizar o backend como monólito modular em NestJS                 | Proposto           | [0002-backend-modular.md](decisions/0002-backend-modular.md)                           |
| ADR-0003 | Utilizar PostgreSQL como fonte principal de persistência            | Proposto           | [0003-persistencia-postgresql.md](decisions/0003-persistencia-postgresql.md)           |
| ADR-0004 | Utilizar Redis como mecanismo auxiliar de cache                     | Proposto           | [0004-cache-redis.md](decisions/0004-cache-redis.md)                                   |
| ADR-0005 | Executar a implantação inicial em servidor único com Docker Compose | Proposto           | [0005-docker-compose.md](decisions/0005-docker-compose.md)                             |

## 3. Convenções

- **Uma decisão por arquivo:** registros curtos, numerados e com títulos descritivos.
- **Identificadores permanentes:** não reutilizar números de ADRs descartados ou substituídos.
- **Estados:** `Proposto`, `Aprovado`, `Rejeitado` ou `Substituído`.
- **Aprovação:** após a revisão pela equipe responsável, alterar o status para `Aprovado` e registrar a data efetiva de aprovação.
- **Histórico:** quando uma decisão aprovada precisar mudar, criar um novo ADR e referenciar o antigo como `Substituído`, preservando seu conteúdo histórico.
- **Evidência:** registrar somente alternativas efetivamente analisadas como “avaliadas”; outras opções podem ser citadas explicitamente como não avaliadas.
- **Separação documental:** detalhes operacionais e versões das ferramentas permanecem no `stack.md` ou em documentação de implementação.

## 4. Decisões futuras — ainda não aprovadas

Os itens abaixo poderão originar **novos ADRs somente quando forem efetivamente discutidos e decididos**:

- Organização física do repositório (monorepo, estrutura de pastas e fronteiras).
- Estratégia de publicação do frontend e endereçamento da API (portas, CORS, HTTPS e eventual proxy reverso).
- Política de versionamento e evolução do banco de dados (migrations).
- Contratos, documentação e eventual versionamento da API.
- Estratégia de configuração entre ambientes.

Autenticação, testes, filas, TTL e invalidação detalhados, CI/CD, observabilidade e backup **não são objeto deste conjunto inicial de ADRs**. Esses temas serão definidos quando houver requisitos suficientes.

## 5. Referências

- [AWS — Architecture Decision Records](https://docs.aws.amazon.com/prescriptive-guidance/latest/architectural-decision-records/adr-process.html)
- [Microsoft — Maintain an architecture decision record](https://learn.microsoft.com/en-us/azure/well-architected/architect-role/architecture-decision-record)
- [ADR Templates — Architectural Decision Records](https://adr.github.io/adr-templates/)

## 6. Histórico

| Data       | Alteração                                                | Responsável |
| ---------- | -------------------------------------------------------- | ----------- |
| 2026-10-22 | Criação do índice e dos cinco ADRs iniciais para revisão | A designar  |
