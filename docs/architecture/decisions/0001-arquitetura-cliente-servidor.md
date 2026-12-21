# ADR-0001 — Adotar arquitetura cliente-servidor com API REST

> **Status do registro:** Aprovado
> **Decisão de base:** Já estabelecida no `overview.md` aprovado  
> **Data do registro:** 2026-10-22  
> **Responsável pela aprovação:** Gestores

## 1. Contexto

O projeto necessita de uma interface web e de um componente responsável pelas regras de negócio, validações e acesso a dados. Os dois componentes serão desenvolvidos e executados de maneira independente, embora a implantação inicial ocorra em um único servidor.

É necessário estabelecer uma fronteira explícita para impedir o acoplamento do navegador à persistência e permitir que a API possa atender outros consumidores no futuro.

## 2. Decisão

**Adotar a arquitetura cliente-servidor com React como cliente web e NestJS como API REST.**

- O React executará no navegador e cuidará de interface, navegação, estados de apresentação e interação com o usuário.
- O NestJS disponibilizará endpoints REST sobre HTTP/HTTPS, com dados de requisição e resposta estruturados conforme os contratos da API, usando JSON como formato principal.
- As regras de negócio, validações obrigatórias, autenticação e autorização pertinentes ficarão no servidor.
- O cliente não estabelecerá conexões diretas com PostgreSQL ou Redis.
- O backend não dependerá da implementação React para processar as operações da API.
- Uma implantação compartilhando o mesmo host **não elimina** a separação lógica entre cliente e servidor.

## 3. Justificativa

A decisão delimita responsabilidades e cria uma interface de comunicação independente da implementação da interface gráfica. Isso facilita manutenção, evolução do frontend e eventual integração de outros consumidores HTTP.

**Alternativas possíveis, não avaliadas formalmente nesta etapa:** aplicação com renderização integrada no servidor e outros modelos de API, como GraphQL. A existência dessas alternativas não representa uma comparação técnica concluída.

## 4. Consequências

### Positivas

- Separação explícita das responsabilidades de apresentação e negócio.
- Possibilidade de evoluir a interface sem exigir alterações na implementação interna das regras de negócio, desde que os contratos sejam mantidos.
- Reutilização potencial da API por outros clientes.
- Isolamento do acesso ao banco de dados no servidor.

### Custos, limitações e riscos

- Será necessário definir e manter contratos de API e tratamento consistente de erros.
- A comunicação HTTP introduz latência e a necessidade de lidar com indisponibilidade da API.
- O navegador deverá acessar uma URL válida da API; nomes internos da rede Docker não são automaticamente endereços acessíveis no navegador.
- Dependendo das origens HTTP utilizadas, poderá ser necessária configuração de CORS ou de um proxy.

## 5. Delimitações

Este ADR **não define** a estratégia de autenticação, a versão pública dos endpoints, o formato de documentação dos contratos, o mecanismo de publicação do frontend ou a topologia de exposição por HTTPS. Esses assuntos terão avaliação própria quando necessários.

## 6. Documentos e referências

- [Visão geral da arquitetura](../overview.md)
- [Stack tecnológica](../stack.md)
- [NestJS — Controllers](https://docs.nestjs.com/controllers)
- [MDN — HTTP](https://developer.mozilla.org/en-US/docs/Web/HTTP)

## 7. Histórico

| Data       | Alteração                                                |
| ---------- | -------------------------------------------------------- |
| 2026-10-22 | Registro inicial da decisão já descrita no `overview.md` |
