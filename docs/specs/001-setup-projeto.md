# Especificação 01 — Fundação técnica do projeto

**Projeto:** Plataforma de Mediação PampaTec  
**Status:** Pronta para implementação, com validação obrigatória das versões e integrações  
**Escopo:** Inicialização reproduzível do ambiente de desenvolvimento e da infraestrutura local  
**Documentos relacionados:** `docs/architecture/overview.md`, `docs/architecture/stack.md`, ADR-0001 a ADR-0005 e `docs/contributingGuide/guide_devs.md`

## 1. Contexto e problema

A Plataforma de Mediação PampaTec ainda não possui uma base executável e padronizada para o desenvolvimento. Sem uma configuração versionada e reproduzível, a equipe fica sujeita a diferenças entre ambientes, incompatibilidades de dependências e soluções locais que contrariem a arquitetura aprovada, como o acesso direto do cliente aos serviços de dados.

É necessário disponibilizar uma fundação técnica única para a aplicação React, a API REST NestJS, o PostgreSQL e o Redis. Essa fundação deverá demonstrar o funcionamento das integrações essenciais **antes** da implementação das funcionalidades de negócio.

## 2. Objetivo da entrega

Estabelecer um ambiente de desenvolvimento que possa ser inicializado a partir do repositório, com configuração documentada e execução coordenada pelo Docker Compose.

A entrega será considerada funcional quando for possível:

1. Inicializar os quatro serviços com o procedimento documentado.
2. Abrir a aplicação React no navegador.
3. Consultar, a partir do computador do desenvolvedor, um endpoint de saúde da API que retorne uma resposta JSON.
4. Demonstrar que a API estabelece conexão com o PostgreSQL por meio do TypeORM.
5. Confirmar a disponibilidade interna do Redis, sem implementar funcionalidades de cache.
6. Verificar o isolamento dos serviços de dados e a persistência do volume do PostgreSQL.

**Resultado esperado:** um ponto de partida técnico estável, reproduzível e independente de regras de negócio.

## 3. Solução proposta

A arquitetura seguirá o modelo **cliente-servidor**, conforme o `overview.md` e os ADRs aprovados.

| Componente     | Tecnologia principal     | Responsabilidade nesta entrega                                                            |
| -------------- | ------------------------ | ----------------------------------------------------------------------------------------- |
| Cliente web    | React, TypeScript e Vite | Disponibilizar uma interface mínima no navegador e permitir a comunicação HTTP com a API. |
| API REST       | NestJS e TypeScript      | Expor um endpoint de saúde e estabelecer a conexão com o banco.                           |
| Banco de dados | PostgreSQL               | Fornecer persistência relacional com volume durável entre recriações de contêineres.      |
| Cache          | Redis                    | Permanecer disponível na rede interna para uma futura integração com a API.               |

O código React será executado no navegador. O contêiner de frontend será responsável por disponibilizar a aplicação; ele **não** será uma camada de acesso ao PostgreSQL ou ao Redis.

O navegador se comunicará com a API por HTTP e receberá respostas em JSON. A API será o único componente da aplicação autorizado a acessar os serviços de dados.

O projeto contará com configurações de ambiente, arquivos de dependências e versões explícitas de imagens Docker. A implementação não deverá introduzir entidades de negócio, autenticação ou mecanismos funcionais de cache.

## 4. Requisitos de implementação

### 4.1. Organização das aplicações

- Inicializar **dois projetos TypeScript independentes**: frontend React e backend NestJS.
- Utilizar React, Vite, `@vitejs/plugin-react`, Axios e TanStack Query no cliente.
- Utilizar NestJS, o adaptador HTTP Express, TypeORM e o driver do PostgreSQL no servidor.
- Manter a API como uma **aplicação modular única**, com módulos, controladores e serviços mínimos, sem introduzir microserviços ou camadas arquiteturais não aprovadas.
- Incluir `package.json` e `package-lock.json` em cada aplicação; utilizar `npm ci` para instalações reproduzíveis.
- Registrar a estrutura final de diretórios no repositório. Esta especificação não impõe antecipadamente um formato de pastas.

### 4.2. Versões e dependências

Adotar como **referências de implementação**, sujeitas à resolução de dependências e à validação real, as versões documentadas em `stack.md`:

| Tecnologia             | Versão de referência |
| ---------------------- | -------------------- |
| Node.js                | 24.22.1 LTS          |
| React e React DOM      | 19.3.1               |
| Vite                   | 8.3.5                |
| `@vitejs/plugin-react` | 6.1.2                |
| NestJS                 | 12.2.0               |
| `@nestjs/typeorm`      | 12.0.2               |
| TypeORM                | 1.1.1                |
| PostgreSQL             | 18.6                 |
| Redis                  | 8.10.2               |

Essas referências **não constituem comprovação prévia de compatibilidade**. A implementação deverá confirmar que as versões existem, são resolvíveis pelo npm e funcionam em conjunto. Se algum ajuste for necessário, registrar a incompatibilidade, a versão efetivamente adotada e o motivo; submeter mudanças relevantes à revisão do responsável técnico e atualizar o `stack.md` antes da conclusão.

### 4.3. Contêineres e rede

- Criar um arquivo `compose.yaml` com quatro serviços independentes: frontend, API, PostgreSQL e Redis.
- Utilizar imagens com versões explícitas, sem a marcação `latest`. Referências iniciais:
  - `node:24.22.1-bookworm-slim`, para os ambientes Node.js;
  - `postgres:18.6-trixie`, para o banco de dados;
  - `redis:8.10.2-alpine3.23`, para o Redis.
- Validar a disponibilidade das marcas de imagem antes de fixá-las na configuração final.
- Publicar somente as portas necessárias para acessar o frontend e a API durante o desenvolvimento.
- **Não publicar portas de PostgreSQL ou Redis no computador hospedeiro por padrão.**
- Isolar os serviços de dados em uma rede interna, acessível pela API e não pelo serviço de frontend. Se forem usadas redes distintas, manter o backend conectado às redes necessárias para atender o navegador e acessar os dados.
- Estabelecer inicialização e verificação de disponibilidade adequadas, sem pressupor que a ordem de criação dos contêineres garanta a prontidão dos serviços.
- Incluir arquivos `.dockerignore` para impedir a inclusão indevida de dependências locais, arquivos sensíveis e artefatos desnecessários nas imagens.

A escolha definitiva de portas, proxy reverso, política de CORS e HTTPS para produção **não integra esta entrega**. Ainda assim, a configuração local escolhida deverá permitir que o navegador realmente alcance a API, e sua solução deverá ser documentada. Endereços internos do Docker não devem ser apresentados como URLs acessíveis diretamente pelo navegador.

### 4.4. Persistência com PostgreSQL

- Configurar a conexão do NestJS ao PostgreSQL por meio do TypeORM e de variáveis de ambiente.
- Verificar a conectividade em um ambiente inicializado do zero, por meio de uma operação simples de banco executada pela API ou verificação equivalente.
- Não utilizar sincronização automática de esquema em produção.
- Configurar um volume persistente compatível com a imagem do PostgreSQL 18; considerar o ponto de montagem `/var/lib/postgresql` e o diretório padrão de dados `/var/lib/postgresql/18/docker` da referência adotada.
- Não criar modelos ou tabelas de domínio fictícios apenas para validar a infraestrutura.
- Adiar a definição da política completa de migrações de esquema para uma decisão posterior.

### 4.5. Redis

- Iniciar Redis como um serviço independente do Docker Compose.
- Mantê-lo acessível internamente à API e não exposto ao navegador ou ao computador hospedeiro por padrão.
- Comprovar que o serviço inicia e responde a uma verificação básica de disponibilidade.
- **Não implementar nesta etapa** integração funcional de cache, expiração, invalidação, filas ou processamento assíncrono.

### 4.6. Comunicação e interface mínima

- Disponibilizar uma página mínima em React, sem funcionalidades de negócio.
- Expor na API um endpoint de saúde sem autenticação, que retorne um código HTTP de sucesso e um JSON simples, sem informações sensíveis.
- Disponibilizar uma URL-base configurável para a API no frontend.
- Confirmar a comunicação entre navegador e API, mediante uma chamada demonstrativa simples ou por procedimento de verificação documentado.
- Manter Axios como cliente HTTP e TanStack Query como solução de gerenciamento de dados assíncronos; a demonstração não precisa criar funcionalidades artificiais para exercitar todas as capacidades dessas bibliotecas.

O endpoint de saúde poderá demonstrar apenas que a API está operacional. A conectividade com o PostgreSQL terá uma verificação específica, evitando confundir disponibilidade do processo com disponibilidade de suas dependências.

### 4.7. Configuração, segurança básica e documentação

- Versionar um arquivo de exemplo para cada conjunto de variáveis de ambiente necessário.
- Documentar a finalidade das variáveis obrigatórias e como configurá-las no ambiente local.
- Não versionar senhas reais, tokens, chaves privadas ou outros segredos.
- Não incluir credenciais de PostgreSQL ou Redis no código ou no pacote distribuído ao navegador.
- Documentar os pré-requisitos e os procedimentos para instalar dependências, iniciar serviços, consultar registros de execução, reconstruir imagens e interromper o ambiente.
- Incluir orientações para resolver falhas comuns, especialmente indisponibilidade de portas, falha na inicialização de serviços e problemas de conexão com o banco.
- Seguir o fluxo do `guide_devs.md`: ramificação criada a partir de `dev`, solicitação de mesclagem destinada a `dev` e integração realizada pelos gestores.

Como referência auxiliar, poderão ser consultadas as instruções de construção de imagens em múltiplas etapas em `.agents/skills/multi-stage-dockerfile/SKILL.md`, **caso estejam disponíveis no repositório**. Seu uso não é obrigatório e não substitui os ADRs aprovados.

## 5. Histórias de usuário

| Identificador | Como                      | Quero                                                                                       | Para                                                             |
| ------------- | ------------------------- | ------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| HU-01         | Desenvolvedor             | Iniciar o ambiente seguindo o repositório e um procedimento único.                          | Começar a trabalhar sem ajustes manuais não documentados.        |
| HU-02         | Desenvolvedor             | Utilizar versões de dependências e imagens controladas.                                     | Reduzir diferenças entre máquinas.                               |
| HU-03         | Usuário                   | Abrir a aplicação React no navegador.                                                       | Acessar a interface de entrada do sistema.                       |
| HU-04         | Desenvolvedor de frontend | Consumir a API por uma URL configurável.                                                    | Manter o cliente independente dos detalhes internos do servidor. |
| HU-05         | Desenvolvedor de backend  | Consultar o estado da API e validar sua conexão com PostgreSQL.                             | Confirmar o funcionamento das integrações essenciais.            |
| HU-06         | Mantenedor                | Preservar os dados do PostgreSQL ao recriar o contêiner.                                    | Não perder informações por causa do ciclo de vida dos serviços.  |
| HU-07         | Mantenedor                | Manter PostgreSQL e Redis isolados do acesso público.                                       | Respeitar os limites de acesso definidos na arquitetura.         |
| HU-08         | Gestor ou revisor         | Executar as verificações descritas na documentação e analisar uma solicitação de mesclagem. | Aprovar a entrega com base em evidências reproduzíveis.          |

## 6. Estratégia de validação

A validação deverá priorizar o **comportamento observável do ambiente**, sem exigir testes sobre a organização interna de arquivos, métodos, módulos ou instruções específicas dos arquivos de construção de imagens.

| Verificação             | Procedimento                                                                                                                 | Resultado esperado                                                                                           |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Dependências            | Executar `npm ci` em ambas as aplicações e seus comandos de compilação.                                                      | Instalação e compilação sem erros de compatibilidade.                                                        |
| Inicialização           | Configurar o ambiente conforme documentado e executar `docker compose up --build`.                                           | Quatro serviços iniciados e condições de disponibilidade atendidas.                                          |
| Frontend                | Acessar pelo navegador o endereço local documentado.                                                                         | Página React apresentada sem falha de carregamento.                                                          |
| API                     | Realizar uma requisição ao endpoint de saúde a partir do computador do desenvolvedor.                                        | Resposta HTTP de sucesso com JSON válido.                                                                    |
| Comunicação cliente–API | Executar a verificação de consumo HTTP descrita na documentação.                                                             | O navegador alcança a API usando uma URL apropriada ao ambiente.                                             |
| Banco                   | Executar uma operação simples de verificação por meio da conexão TypeORM.                                                    | Conexão com PostgreSQL estabelecida com as variáveis configuradas.                                           |
| Redis                   | Executar uma verificação de disponibilidade pela rede ou pelo contêiner apropriado.                                          | Serviço disponível internamente, sem uso funcional de cache.                                                 |
| Isolamento              | Inspecionar as portas publicadas e as redes dos serviços.                                                                    | PostgreSQL e Redis sem publicação de portas no hospedeiro e inacessíveis diretamente ao serviço de frontend. |
| Persistência            | Registrar um dado técnico temporário no PostgreSQL, recriar apenas o contêiner e consultá-lo novamente, sem apagar o volume. | Dado preservado após recriação. O dado de prova poderá ser removido ao término da verificação.               |
| Segurança básica        | Inspecionar arquivos versionados e o conteúdo disponibilizado ao navegador.                                                  | Ausência de credenciais reais, conexões diretas aos serviços de dados e artefatos sensíveis.                 |

As verificações deverão possuir instruções e resultados esperados documentados. A reprodução a partir de uma configuração limpa será o principal teste de aceitação da fundação.

## 7. Critérios de aceite

A entrega somente será considerada concluída quando todos os itens a seguir forem comprovados:

### Estrutura e dependências

- [ ] Existem projetos independentes de frontend e backend, ambos com TypeScript, `package.json` e `package-lock.json` versionados.
- [ ] React, Vite, NestJS, TypeORM e demais dependências essenciais são instalados e compilados com sucesso, em versões compatíveis com o `stack.md` ou em ajustes devidamente aprovados.
- [ ] O repositório contém o arquivo `compose.yaml` e as configurações de construção necessárias para os quatro serviços.
- [ ] Todas as imagens utilizadas possuem versão explícita, sem `latest`.

### Funcionamento e integração

- [ ] O ambiente é inicializado pelo procedimento documentado, sem etapas manuais ocultas.
- [ ] O frontend carrega no navegador.
- [ ] O endpoint de saúde da API responde com HTTP de sucesso e JSON válido.
- [ ] O navegador consegue alcançar a API pelo endereço configurado para o ambiente.
- [ ] A API estabelece conexão com PostgreSQL por meio do TypeORM em uma inicialização limpa.
- [ ] O Redis inicia e sua disponibilidade interna pode ser comprovada.

### Persistência e isolamento

- [ ] Os dados do PostgreSQL permanecem disponíveis após recriar seu contêiner sem excluir o volume.
- [ ] PostgreSQL e Redis não publicam portas no computador hospedeiro na configuração padrão.
- [ ] A rede e a configuração da aplicação impedem o acesso direto do serviço de frontend aos serviços de dados.
- [ ] Nenhuma credencial de banco ou Redis é incorporada ao código executado no navegador.

### Documentação e revisão

- [ ] Há exemplos de variáveis de ambiente, sem segredos reais versionados.
- [ ] Os arquivos `.dockerignore` excluem dependências locais, segredos e artefatos desnecessários dos contextos de construção.
- [ ] A documentação explica como configurar, executar, validar, reconstruir, consultar registros e encerrar o ambiente.
- [ ] Os resultados das verificações previstas na seção 6 estão disponíveis para revisão.
- [ ] A alteração é encaminhada por solicitação de mesclagem para `dev`, conforme o `guide_devs.md`, sem integração direta em `main` pelos desenvolvedores.

## 8. Fora do escopo

Não fazem parte desta entrega:

- Funcionalidades de negócio, modelos de domínio, telas definitivas ou fluxos da Plataforma de Mediação PampaTec.
- Autenticação, autorização, sessões ou gerenciamento de perfis de usuário.
- Contratos completos, documentação formal ou estratégia de versionamento da API.
- Definição definitiva de portas, CORS, HTTPS, DNS, proxy reverso ou implantação de produção.
- Funcionalidades de cache com Redis, tempo de expiração, invalidação, filas, mensageria ou execução de tarefas em segundo plano.
- Migrações completas de esquema, rotinas de cópia de segurança, restauração ou operação do banco em produção.
- Integração e entrega contínuas, observabilidade, métricas, centralização de registros e políticas automatizadas de segurança.
- Alta disponibilidade, múltiplos servidores, Kubernetes ou arquitetura distribuída.

## 9. Restrições e observações

1. **Conformidade arquitetural:** a implementação deverá respeitar o `overview.md` e os ADR-0001 a ADR-0005. Mudanças que alterem decisões aprovadas devem ser submetidas a nova avaliação arquitetural.
2. **Validação das versões:** o `stack.md` ainda estava em revisão quando esta especificação foi elaborada. As versões listadas são referências, e sua compatibilidade não deve ser presumida sem instalação e execução reais.
3. **Ausência de requisitos de negócio:** o trabalho é deliberadamente limitado à fundação técnica. Não devem ser inventados usuários, entidades, telas ou jornadas para justificar testes.
4. **Decisões futuras:** estrutura definitiva de repositório, migrações, estratégias de comunicação em produção e configurações operacionais serão tratadas em etapas próprias, caso não sejam necessárias à conclusão desta entrega.
5. **Rastreabilidade:** a especificação deve acompanhar a tarefa correspondente no GitLab, e a solicitação de mesclagem deve apontar quais critérios de aceite foram atendidos e quais evidências os comprovam.
