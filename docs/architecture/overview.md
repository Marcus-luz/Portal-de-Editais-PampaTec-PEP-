# Visão Geral da Arquitetura

> **Status:** Aprovado
> **Escopo:** Arquitetura lógica e implantação inicial do projeto  
> **Documentos relacionados:** `adr.md` e `stack.md`

## 1. Objetivo

Este documento descreve a arquitetura inicial do sistema, as responsabilidades dos componentes, o fluxo de comunicação e as premissas de implantação. Ele apresenta uma visão de alto nível; detalhes de implementação e escolhas tecnológicas específicas serão registrados em documentos próprios.

## 2. Estilo arquitetural

O sistema seguirá o modelo **cliente-servidor**:

- **Cliente:** aplicação web desenvolvida com React, executada no navegador e responsável pela interface e pelas interações com o usuário.
- **Servidor:** API REST desenvolvida com NestJS, responsável pelo processamento das requisições, regras de negócio e acesso aos serviços de dados.
- **Comunicação:** requisições HTTP/HTTPS, com respostas estruturadas em JSON.

O cliente e a API serão componentes independentes. O cliente **não acessará diretamente** PostgreSQL ou Redis. A API poderá, no futuro, atender outros consumidores além do frontend React.

O backend adotará **organização modular**, utilizando os mecanismos de módulos, controllers e services do NestJS. Essa organização interna não implica adoção de microserviços.

## 3. Visão dos componentes

### 3.1. Cliente — React

O frontend será executado no navegador do usuário e terá como responsabilidades:

- Renderizar a interface gráfica.
- Gerenciar estados de apresentação e interações do usuário.
- Realizar requisições HTTP/HTTPS à API REST.
- Apresentar os dados retornados pelo servidor.
- Executar validações de interface e oferecer navegação entre páginas.

**Limite de responsabilidade:** validações realizadas no cliente melhoram a experiência de uso, mas não substituem as validações e verificações de autorização na API.

### 3.2. Servidor — NestJS

O backend será uma API REST construída com NestJS sobre Node.js e TypeScript, responsável por:

- Expor endpoints REST para o cliente.
- Validar, processar e responder às requisições.
- Centralizar regras de negócio.
- Implementar autenticação e autorização, conforme os requisitos de cada funcionalidade.
- Gerenciar operações de leitura e escrita no PostgreSQL por meio da camada de persistência.
- Gerenciar mecanismos de cache com Redis.
- Suportar tarefas assíncronas quando houver necessidade definida.
- Padronizar respostas e tratamento de erros.

A API será organizada em módulos, controllers e services, com responsabilidades bem delimitadas.

### 3.3. Persistência — PostgreSQL

O PostgreSQL será o banco de dados relacional e a **fonte principal de dados persistentes** do sistema. Suas responsabilidades incluem:

- Armazenar entidades e registros da aplicação.
- Garantir integridade referencial mediante relacionamentos e restrições.
- Executar consultas e transações.
- Preservar consistência e durabilidade dos dados.

O acesso ao PostgreSQL ocorrerá exclusivamente por meio do backend. A tecnologia de persistência específica será detalhada no `stack.md`.

### 3.4. Cache e suporte a processamento assíncrono — Redis

O Redis será utilizado como armazenamento em memória, **inicialmente voltado a cache**, para reduzir consultas repetitivas ao PostgreSQL e melhorar o desempenho quando justificável.

Possíveis usos, sujeitos a requisitos e decisões futuras:

- Cache temporário de dados consultados com frequência.
- Expiração de dados em cache por TTL.
- Armazenamento de sessões, se necessário.
- Suporte a mecanismos de filas e processamento assíncrono, se adotados futuramente.

O Redis **não substituirá o PostgreSQL** como fonte principal dos dados persistentes. A adoção de filas, mecanismos de mensageria e workers ainda **não está definida**.

## 4. Diagrama de contexto e comunicação

```mermaid
flowchart TB
    U["Usuário / Navegador<br/>React"]

    subgraph H["Servidor único — Docker Compose"]
        W["Serviço de frontend<br/>entrega da aplicação React"]
        A["Backend<br/>NestJS API REST"]
        P[("PostgreSQL<br/>dados persistentes")]
        R[("Redis<br/>cache")]
    end

    U -->|"Carrega a aplicação web"| W
    U -->|"HTTP/HTTPS · JSON"| A
    A -->|"Leitura / escrita"| P
    A <-->|"Consulta / atualização de cache"| R
```

**Observação:** o código React é executado no navegador. O serviço de frontend no Docker é responsável por disponibilizar a aplicação, mas as requisições à API partem do navegador. O modo de entrega do frontend (servidor de desenvolvimento, servidor de arquivos estáticos ou proxy) ainda será definido para cada ambiente.

## 5. Fluxo típico de leitura de dados

1. O usuário interage com a interface React.
2. O navegador envia uma requisição HTTP/HTTPS à API NestJS.
3. A API valida a entrada, aplica as verificações pertinentes e executa as regras de negócio.
4. **Quando a funcionalidade usar cache**, a API consulta o Redis.
5. Se houver uma entrada válida em cache, a API poderá utilizá-la; caso contrário, consulta o PostgreSQL.
6. Quando apropriado, a API registra os dados obtidos no Redis com uma política de expiração.
7. A API retorna uma resposta JSON ao cliente.
8. O React processa a resposta e atualiza a interface.

Esse fluxo descreve uma **consulta com possibilidade de cache**. Operações de escrita exigirão regras próprias de persistência e invalidação/atualização de cache, a serem definidas posteriormente.

## 6. Implantação e execução

A implantação inicial ocorrerá em **um único servidor**, utilizando **Docker Compose** para definir e executar os serviços da aplicação.

Estão previstos contêineres/serviços independentes para:

- Frontend.
- API NestJS.
- PostgreSQL.
- Redis.

A proposta é que os componentes de aplicação sejam acessados pelas portas configuradas para o ambiente, enquanto PostgreSQL e Redis permaneçam acessíveis somente aos serviços autorizados na rede interna do Docker, salvo necessidade operacional explícita.

A configuração de portas, redes, volumes, segredos, healthchecks e política de inicialização será detalhada na etapa de infraestrutura. Em produção, deverá ser avaliada a exposição por HTTPS e eventual uso de proxy reverso.

## 7. Diretrizes e restrições

- Manter **separação de responsabilidades** entre apresentação, negócio e persistência.
- Estabelecer a **API REST como fronteira de comunicação** entre frontend e backend.
- Impedir acesso direto do cliente aos serviços de dados.
- Utilizar o PostgreSQL como fonte de verdade para os dados persistentes.
- Tratar Redis como mecanismo auxiliar, com estratégias de uso definidas por necessidade.
- Favorecer modularidade no NestJS e simplicidade operacional na implantação inicial.
- Preservar a possibilidade de evolução sem assumir microserviços ou infraestrutura distribuída neste estágio.
