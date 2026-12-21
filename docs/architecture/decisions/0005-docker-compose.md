# ADR-0005 — Executar a implantação inicial em servidor único com Docker Compose

> **Status do registro:** Aprovado
> **Decisão de base:** Já estabelecida no `overview.md` aprovado  
> **Data do registro:** 2026-10-22  
> **Responsável pela aprovação:** Gestores

## 1. Contexto

A implantação inicial utilizará um único servidor. O projeto precisa executar a aplicação frontend, a API, o banco de dados e o serviço de cache com dependências e configurações organizadas, buscando reprodução simples do ambiente e agilidade na implantação.

É necessário estabelecer uma forma uniforme de definir os serviços sem introduzir orquestração distribuída antes que exista necessidade operacional.

## 2. Decisão

**Utilizar Docker e Docker Compose para definir e executar a infraestrutura inicial em um único servidor.**

- Disponibilizar serviços/contêineres independentes para frontend, API NestJS, PostgreSQL e Redis.
- Executar cada serviço com sua configuração e dependências apropriadas.
- Permitir comunicação entre os serviços necessários pela rede Docker.
- Manter PostgreSQL e Redis sem publicação de portas para acesso público por padrão.
- Preservar os dados persistentes do PostgreSQL em armazenamento independente do ciclo de recriação do contêiner.
- Tratar o serviço de frontend como responsável por entregar a aplicação React; o código React será executado no navegador.

## 3. Justificativa

Docker Compose oferece uma definição declarativa dos serviços que facilita inicialização, desenvolvimento e operação da aplicação em um único host. Contêineres distintos permitem separar dependências e ciclos de vida sem exigir uma plataforma de orquestração distribuída.

**Alternativas possíveis, não avaliadas formalmente nesta etapa:** instalação manual dos componentes no host, execução sem contêineres ou orquestração distribuída como Kubernetes. A complexidade adicional dessas opções não é exigida pelo cenário inicial conhecido.

## 4. Consequências

### Positivas

- Ambiente definido como configuração versionável.
- Inicialização coordenada de múltiplos serviços.
- Isolamento das dependências de execução dos componentes.
- Caminho inicial simples para reprodução e implantação em servidor único.

### Custos, limitações e riscos

- O servidor representa um ponto único de falha para a implantação inicial.
- Recursos de processamento, memória, disco e rede são compartilhados no mesmo host.
- A operação passa a depender da configuração e manutenção do Docker e do Compose.
- Definição de serviços não elimina a necessidade de tratar readiness, persistência e configuração segura.
- A estratégia de acesso do navegador à API deverá considerar endereços publicados e não somente nomes da rede interna Docker.

## 5. Delimitações

Este ADR **não define** portas específicas, arquivos Compose por ambiente, imagens ou versões de contêineres, critérios de saúde, mecanismo de segredos, servidor web do frontend, política de reinicialização, proxy reverso, HTTPS, CI/CD ou processos de backup. As referências de imagens estão no `stack.md`; as configurações operacionais serão abordadas durante a implementação.

## 6. Documentos e referências

- [Visão geral da arquitetura](../overview.md)
- [Stack tecnológica](../stack.md)
- [Docker — Compose](https://docs.docker.com/compose/)
- [Docker — Networking in Compose](https://docs.docker.com/compose/how-tos/networking/)
- [Docker — Control startup order](https://docs.docker.com/compose/how-tos/startup-order/)

## 7. Histórico

| Data       | Alteração                                                |
| ---------- | -------------------------------------------------------- |
| 2026-10-22 | Registro inicial da decisão já descrita no `overview.md` |
