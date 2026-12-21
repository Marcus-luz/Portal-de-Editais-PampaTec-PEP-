# ADR-0003 — Utilizar PostgreSQL como fonte principal de persistência

> **Status do registro:** Aprovado
> **Decisão de base:** Já estabelecida no `overview.md` aprovado  
> **Data do registro:** 2026-10-22  
> **Responsável pela aprovação:** Gestores

## 1. Contexto

O sistema deverá armazenar entidades e registros de maneira persistente, com suporte a relacionamentos, integridade referencial, transações e consistência. O navegador não deverá acessar diretamente os dados persistentes; o backend será responsável por mediar essas operações.

É necessário definir qual componente detém a autoridade sobre os dados, especialmente porque o sistema também utilizará Redis para cache.

## 2. Decisão

**Utilizar PostgreSQL como banco de dados relacional principal e fonte de verdade dos dados persistentes do sistema.**

- Executar leituras e escritas persistentes por meio da API NestJS.
- Utilizar uma camada de persistência na API; o `stack.md` já seleciona TypeORM para essa integração.
- Aplicar no banco as restrições e transações adequadas às invariantes dos dados.
- Não usar o Redis como substituto da persistência principal.
- Manter os dados persistentes fora do ciclo de vida efêmero dos contêineres, utilizando armazenamento apropriado ao ambiente.

## 3. Justificativa

PostgreSQL atende às necessidades previstas de armazenamento relacional, integridade e operações transacionais. Uma fonte principal bem definida reduz ambiguidades de consistência quando houver cache no backend.

**Alternativas possíveis, não avaliadas formalmente nesta etapa:** outros bancos relacionais e bancos orientados a documentos. A escolha atual representa a tecnologia definida pelo projeto, não uma análise comparativa documentada dessas alternativas.

## 4. Consequências

### Positivas

- Modelo relacional com restrições de integridade e transações.
- Fonte de verdade explícita para operações persistentes.
- Separação entre os dados duráveis e o cache temporário.
- Integração prevista com o ORM definido no `stack.md`.

### Custos, limitações e riscos

- A disponibilidade da API para operações dependentes de dados estará vinculada à disponibilidade do PostgreSQL.
- Alterações no modelo de dados demandarão gerenciamento cuidadoso de schema e compatibilidade.
- A persistência exige configuração correta de armazenamento e tratamento da vida útil dos contêineres.
- A presença de cache exigirá tratamento de dados potencialmente desatualizados em relação ao banco.

## 5. Delimitações

Este ADR **não define** a política de migrations, a convenção de entidades, o desenho do esquema relacional, a política de backup ou a forma de operação do banco em produção. Esses temas serão tratados em etapas posteriores. Versões e imagens Docker são mantidas no `stack.md`.

## 6. Documentos e referências

- [Visão geral da arquitetura](../overview.md)
- [Stack tecnológica](../stack.md)
- [PostgreSQL — Documentação oficial](https://www.postgresql.org/docs/)
- [TypeORM — Documentação oficial](https://typeorm.io/docs/)

## 7. Histórico

| Data       | Alteração                                                |
| ---------- | -------------------------------------------------------- |
| 2026-10-22 | Registro inicial da decisão já descrita no `overview.md` |
