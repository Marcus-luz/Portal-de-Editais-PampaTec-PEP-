# ADR-0004 — Utilizar Redis como mecanismo auxiliar de cache

> **Status do registro:** Aprovado
> **Decisão de base:** Já estabelecida no `overview.md` aprovado  
> **Data do registro:** 2026-10-22  
> **Responsável pela aprovação:** Gestores

## 1. Contexto

A API poderá executar leituras recorrentes no PostgreSQL. Algumas funcionalidades poderão se beneficiar do armazenamento temporário de resultados para reduzir trabalho repetitivo e melhorar os tempos de resposta.

Como PostgreSQL será a fonte principal de persistência, o projeto precisa delimitar o papel do Redis para que o cache não seja confundido com armazenamento durável nem introduzido indiscriminadamente.

## 2. Decisão

**Disponibilizar Redis como serviço auxiliar de cache, acessado e controlado pelo backend NestJS.**

- Empregar Redis inicialmente para armazenamento temporário de dados nos casos em que houver benefício justificado.
- Manter PostgreSQL como fonte de verdade para os dados persistentes.
- Não permitir acesso direto do navegador ao Redis.
- Não pressupor que todas as requisições ou endpoints utilizarão cache.
- Definir regras de expiração, invalidação e comportamento de falha quando as primeiras funcionalidades com cache forem projetadas.

## 3. Justificativa

Redis disponibiliza armazenamento em memória e pode reduzir consultas repetidas ao banco em cenários adequados. Ao preservar seu papel auxiliar, o projeto mantém uma distinção nítida entre desempenho e persistência.

**Alternativas possíveis, não avaliadas formalmente nesta etapa:** executar todas as consultas diretamente no PostgreSQL, utilizar cache em memória do processo da API ou escolher outra solução de cache. O uso concreto do Redis deverá ser justificado por funcionalidade.

## 4. Consequências

### Positivas

- Possibilidade de diminuir a repetição de leituras no PostgreSQL.
- Serviço de cache independente da execução da API.
- Centralização no backend das regras de acesso ao cache.
- Flexibilidade para adotar cache gradualmente, onde fizer sentido.

### Custos, limitações e riscos

- Adição de um serviço à infraestrutura e de mais um ponto possível de falha.
- Possibilidade de retorno de dados obsoletos se expiração e invalidação forem inadequadas.
- Consumo adicional de memória e necessidade de definir comportamento quando o Redis estiver indisponível.
- Maior complexidade nas operações de escrita que impactarem dados previamente armazenados em cache.

## 5. Delimitações

Este ADR **não aprova** o uso de Redis para sessões, filas, mensageria ou workers. Também não define biblioteca de integração, TTLs, formatos de chave ou estratégias específicas de invalidação e contingência. Essas decisões dependem de requisitos posteriores.

## 6. Documentos e referências

- [Visão geral da arquitetura](../overview.md)
- [Stack tecnológica](../stack.md)
- [Redis — Documentação oficial](https://redis.io/docs/latest/)
- [NestJS — Caching](https://docs.nestjs.com/techniques/caching)

## 7. Histórico

| Data       | Alteração                                                |
| ---------- | -------------------------------------------------------- |
| 2026-10-22 | Registro inicial da decisão já descrita no `overview.md` |
