# ADR-0002 — Organizar o backend como monólito modular em NestJS

> **Status do registro:** Aprovado
> **Decisão de base:** Já estabelecida no `overview.md` aprovado  
> **Data do registro:** 2026-10-22  
> **Responsável pela aprovação:** Gestores

## 1. Contexto

A API será responsável por centralizar as regras de negócio, o processamento das requisições e o acesso a PostgreSQL e Redis. O projeto está em fase inicial e será implantado em um único servidor; ainda não existem requisitos que justifiquem a distribuição de funcionalidades em serviços de backend independentes.

É necessário manter o código organizado, reduzindo o acoplamento entre funcionalidades sem aumentar prematuramente o esforço de desenvolvimento e operação.

## 2. Decisão

**Organizar o backend como uma única aplicação NestJS, estruturada em módulos com responsabilidades bem delimitadas.**

- Utilizar os recursos de `modules`, `controllers` e `providers/services` do NestJS.
- Conter a lógica de negócio nos componentes apropriados, evitando concentrá-la nos controllers.
- Definir fronteiras funcionais claras e expor dependências entre módulos de modo explícito, quando necessário.
- Manter o backend como uma unidade de implantação inicialmente, sem decomposição em microserviços.
- Avaliar novas abstrações apenas quando resolverem um problema concreto.

## 3. Justificativa

A modularização oferece organização interna e facilita manutenção e evolução do código, ao mesmo tempo que preserva uma execução e implantação mais simples. A arquitetura cliente-servidor continua válida independentemente de o backend ser um monólito modular.

**Alternativas possíveis, não avaliadas formalmente nesta etapa:** backend sem fronteiras modulares e arquitetura de microserviços. Não há avaliação documentada de custos e benefícios dessas alternativas para os requisitos atuais.

## 4. Consequências

### Positivas

- Menor complexidade operacional do que múltiplos serviços de backend.
- Organização explícita de responsabilidades e dependências.
- Facilidade de compartilhamento controlado de funcionalidades dentro da mesma aplicação.
- Possibilidade de revisar limites dos módulos antes de considerar qualquer extração futura.

### Custos, limitações e riscos

- Os módulos compartilham o mesmo processo de execução e ciclo de implantação.
- Um problema que comprometa o processo da API poderá afetar diferentes funcionalidades.
- A modularidade depende de disciplina técnica; um código excessivamente acoplado pode transformar o monólito em uma estrutura difícil de manter.

## 5. Delimitações

Este ADR **não define** a estrutura física das pastas, uma arquitetura em camadas obrigatória, convenções detalhadas de módulos nem a adoção de Clean Architecture, DDD ou CQRS. Tais escolhas somente serão documentadas se apresentarem impacto arquitetural relevante.

## 6. Documentos e referências

- [Visão geral da arquitetura](../overview.md)
- [Stack tecnológica](../stack.md)
- [NestJS — Modules](https://docs.nestjs.com/modules)
- [NestJS — Providers](https://docs.nestjs.com/providers)

## 7. Histórico

| Data       | Alteração                                                |
| ---------- | -------------------------------------------------------- |
| 2026-10-22 | Registro inicial da decisão já descrita no `overview.md` |
