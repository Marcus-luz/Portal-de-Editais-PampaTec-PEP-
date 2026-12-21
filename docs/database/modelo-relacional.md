# Modelo Relacional de Dados — Plataforma de Mediação PampaTec (PEP)

> **Projeto:** Plataforma de Mediação PampaTec (PEP)  
> **Grupo:** Grupo 03 — Resolução de Problemas VI (AL0347)  
> **Issue de Referência:** [#4 — 04 – BANCO – Modelar banco de dados](https://gitlab.unipampa.edu.br/ales/rp-vi-2026-2/grupo-3/-/work_items/4)  
> **Fonte Canônica de Requisitos:** Wiki Oficial do Grupo 03 ([`diagramas/cd`](https://gitlab.unipampa.edu.br/ales/rp-vi-2026-2/grupo-3/-/wikis/diagramas/cd), [`Regras-de-Negocio`](https://gitlab.unipampa.edu.br/ales/rp-vi-2026-2/grupo-3/-/wikis/Regras-de-Negocio), [`Requisitos-Funcionais`](https://gitlab.unipampa.edu.br/ales/rp-vi-2026-2/grupo-3/-/wikis/Requisitos-Funcionais), [`srs/requisitos/documentacao`](https://gitlab.unipampa.edu.br/ales/rp-vi-2026-2/grupo-3/-/wikis/srs/requisitos/documentacao))  
> **Versão:** 2.1 (CD da Wiki + estruturas exigidas pela Issue #4 e pelos RFs do MVP)  
> **SGBD Alvo:** PostgreSQL 16+ (ADR-0003)  
> **ORM:** TypeORM 1.1+ / NestJS 12.3+  

---

## 1. Fundamentação e Rastreabilidade

Este modelo físico-relacional é a tradução direta do **Diagrama de Classes Conceitual (CD)** e das regras de negócio do Marco de Planejamento elaboradas pelos Gerentes de Projeto do Grupo 03, garantindo paridade total com o SRS:

1. **Entidade Central `PlanoDeNegocio`:** Representa a proposta submetida, integrando a triagem de impacto ambiental via atributo obrigatório `potencial_poluidor` (norma CONSEMA) e os anexos documentais exigidos no MVP (US02).
2. **Identidade e Especialização de Papéis (Opção A):** Tabela canônica `usuario` centralizando credenciais (e-mail, senha criptografada e Google OAuth 2.0) vinculada 1:1 às entidades de domínio `empreendedor` e `avaliador`.
3. **Regra de Formalização do CNPJ (RN03):** O `empreendedor` aceita CPF ou CNPJ no cadastro inicial, acompanhando a data limite de 60 dias para formalização pós-aprovação.
4. **Loop de Mentoria e Auditoria (US22, US23):** A tabela `mentoria` isola comentários e orientações imutáveis dos gestores, viabilizando o rastro formal de ajustes antes da banca.
5. **Avaliação Colegiada e Pré-avaliação (US10, US11, US25):** Tabela `avaliacao` vinculando o avaliador ao plano, com notas da rubrica, parecer descritivo obrigatório e flag `status_rascunho`. Multiplicidade: 1 a 7 avaliações por plano.
6. **Defesa Síncrona / Pitch (US24):** Tabela `banca` opcional (0..1) armazenando data/hora e o `link_reuniao` previsto para integração com Google Meet/Agenda.
7. **Empresas Associadas (Edital 271/2019):** Tabela `projeto_ped` opcional (0..1) para planos vinculados a laboratórios acadêmicos.

### 1.1 Extensões em relação ao CD (v2.1)

O CD da Wiki é **conceitual** e omite estruturas que a Issue #4 exige explicitamente (*documentos, etapas e histórico*) e que os RFs do MVP pressupõem. As tabelas abaixo não alteram nenhuma classe do CD; apenas materializam associações e rastros que ele deixa implícitos:

| Tabela nova | Motivo | Requisitos |
|---|---|---|
| `documento` | Substitui os campos `url_documento_plano` / `url_anexos_comprobatorios`. Cada envio gera uma linha nova e imutável (`versao` incremental + `hash_sha256`). | RF02, RF06, RNF-RAS |
| `historico_status` | Registro *append-only* de cada transição de `plano_de_negocio.status`, que alimenta a linha do tempo da proposta. | RF03, RF05, RF07, RNF-RAS |
| `triagem` | Decisão formal do gestor na conferência documental: aprova, solicita ajuste ou reprova com justificativa. | RF06 |
| `pendencia` | Itens de correção gerados por uma triagem, cada um apontando o campo ou o tipo de documento a corrigir. | RF04, RF06 |
| `designacao_avaliador` | Atribuição formal do avaliador à proposta, gravada antes da liberação; serve de base para o controle de acesso. | RF08, RF09 |

### 1.2 Decisões de modelagem

1. **Manifestação inicial (RF01) não tem tabela própria.** Conforme o RF01, a manifestação válida *cria a proposta como Submetida*. Ela corresponde, portanto, à inserção do `plano_de_negocio` (status `SUBMETIDA`) acompanhada da primeira linha de `historico_status` (`status_anterior = NULL`). Os documentos chegam depois, em `documento` (RF02).
2. **Status atual desnormalizado + histórico.** `plano_de_negocio.status` guarda a etapa atual (consulta rápida para o painel, RF05); `historico_status` guarda a trilha. Toda mudança de status deve ocorrer na **mesma transação** que insere a linha de histórico.
3. **Imutabilidade.** `documento`, `historico_status`, `triagem` e `mentoria` são *append-only*: a aplicação não emite `UPDATE`/`DELETE` sobre essas tabelas. Correções geram novas linhas (nova versão de documento, nova triagem).
4. **Acesso do avaliador garantido no banco (RF09).** `avaliacao (plano_de_negocio_id, avaliador_id)` é FK composta para `designacao_avaliador (plano_de_negocio_id, avaliador_id)`; não é possível gravar avaliação de proposta não atribuída.
5. **Rascunho (RF25) × parecer obrigatório (RF10).** `parecer_descritivo` e as notas aceitam `NULL` enquanto `status_rascunho = true`; um `CHECK` exige parecer não vazio e todas as notas quando `status_rascunho = false`.
6. **Nota (RF11).** O RF11 pede o **somatório** das notas da rubrica; `nota_final` (média ponderada) foi substituída por `nota_total = nota_inovacao + nota_mercado + nota_equipe`, calculada pela aplicação ao finalizar a avaliação. Rubrica parametrizável por edital fica fora do MVP.
7. **Tipos de documento provisórios.** A Wiki não lista os documentos obrigatórios do edital; os valores de `tipo_documento` são provisórios e devem ser confirmados pelos gerentes de projeto.

---

## 2. Diagrama Entidade-Relacionamento (ERD Físico)

```mermaid
erDiagram
    %% IDENTIDADE E ACESSO
    usuario ||--o| empreendedor : "autentica (1:1)"
    usuario ||--o| avaliador : "autentica (1:1)"
    usuario ||--o{ mentoria : "registra_orientacao"
    usuario ||--o{ triagem : "realiza (gestor)"
    usuario ||--o{ designacao_avaliador : "designa (gestor)"
    usuario |o--o{ historico_status : "movimenta"
    usuario ||--o{ documento : "envia"

    %% REGRAS DE EDITAL E SUBMISSAO
    edital ||--o{ plano_de_negocio : "regulamenta (1:N)"
    empreendedor ||--|{ plano_de_negocio : "submete (1:N)"
    plano_de_negocio ||--o{ documento : "possui_versoes (RF02)"

    %% TRIAGEM, ETAPAS E HISTORICO
    plano_de_negocio ||--|{ historico_status : "registra_transicao (RF07)"
    plano_de_negocio ||--o{ triagem : "passa_por (RF06)"
    triagem ||--o{ pendencia : "aponta (RF04)"
    plano_de_negocio ||--o{ mentoria : "orientado_por (0..N)"

    %% CICLO DE AVALIACAO E BANCA
    plano_de_negocio ||--o{ designacao_avaliador : "recebe (RF08)"
    avaliador ||--o{ designacao_avaliador : "e_designado"
    designacao_avaliador ||--o| avaliacao : "habilita (RF09)"
    plano_de_negocio ||--o{ avaliacao : "obtem (1..7)"
    avaliador ||--o{ avaliacao : "elabora (1:N)"
    plano_de_negocio ||--o| banca : "aciona_pitch (0..1)"
    plano_de_negocio ||--o| projeto_ped : "integra_laboratorio (0..1)"

    usuario {
        uuid id PK
        varchar nome "obrigatório"
        varchar email UK "obrigatório"
        varchar senha_hash "nulo se OAuth puro"
        varchar google_sub UK "nulo se login interno"
        varchar tipo_usuario "GESTOR | AVALIADOR | EMPREENDEDOR"
        boolean ativo "padrão true"
        timestamptz criado_em
        timestamptz atualizado_em
    }

    empreendedor {
        uuid id PK
        uuid usuario_id UK, FK
        varchar cpf_cnpj UK "obrigatório (RN03)"
        varchar razao_social
        varchar telefone
        timestamptz data_limite_cnpj "prazo de 60 dias pós-aprovação"
        timestamptz criado_em
    }

    avaliador {
        uuid id PK
        uuid usuario_id UK, FK
        varchar instituicao
        varchar area_expertise
        text biografia
        timestamptz criado_em
    }

    edital {
        uuid id PK
        varchar numero_edital "obrigatório"
        integer ano "obrigatório"
        varchar titulo "obrigatório"
        varchar tipo_edital "INCUBACAO | ASSOCIADA"
        text descricao
        timestamptz data_abertura
        timestamptz data_encerramento
        boolean ativo "padrão true"
        timestamptz criado_em
    }

    plano_de_negocio {
        uuid id PK
        uuid edital_id FK
        uuid empreendedor_id FK
        varchar titulo "obrigatório"
        text resumo_executivo "obrigatório"
        varchar potencial_poluidor "BAIXO | MEDIO | ALTO (CONSEMA)"
        varchar status "SUBMETIDA | EM_MENTORIA | EM_AVALIACAO | AGENDADA_BANCA | APROVADA | REPROVADA"
        timestamptz submetido_em
        timestamptz atualizado_em
    }

    documento {
        uuid id PK
        uuid plano_de_negocio_id FK
        varchar tipo_documento "PLANO_DE_NEGOCIO | DOCUMENTO_PESSOAL | COMPROVANTE | OUTRO"
        integer versao "UK com plano + tipo"
        varchar nome_arquivo "obrigatório"
        varchar caminho_armazenamento "obrigatório"
        varchar mime_type "obrigatório"
        bigint tamanho_bytes "obrigatório"
        char hash_sha256 "integridade (imutável)"
        uuid enviado_por FK
        timestamptz enviado_em
    }

    historico_status {
        uuid id PK
        uuid plano_de_negocio_id FK
        varchar status_anterior "nulo na criação"
        varchar status_novo "obrigatório"
        uuid alterado_por FK "nulo se automático"
        text justificativa
        timestamptz alterado_em "append-only"
    }

    triagem {
        uuid id PK
        uuid plano_de_negocio_id FK
        uuid gestor_id FK
        varchar decisao "APROVADA | AJUSTE_SOLICITADO | REPROVADA"
        text justificativa "obrigatória se não aprovada"
        timestamptz realizada_em
    }

    pendencia {
        uuid id PK
        uuid triagem_id FK
        varchar campo "campo do formulário"
        varchar tipo_documento "documento a corrigir"
        text descricao "obrigatório"
        timestamptz resolvida_em "nulo = em aberto"
        timestamptz criada_em
    }

    mentoria {
        uuid id PK
        uuid plano_de_negocio_id FK
        uuid autor_id FK
        text comentario "obrigatório"
        timestamptz data_hora_registro "imutável para auditoria"
    }

    designacao_avaliador {
        uuid id PK
        uuid plano_de_negocio_id FK "UK com avaliador"
        uuid avaliador_id FK "UK com plano"
        uuid designado_por FK
        timestamptz designado_em
        timestamptz revogado_em "nulo = ativa"
    }

    avaliacao {
        uuid id PK
        uuid plano_de_negocio_id FK "FK composta -> designacao"
        uuid avaliador_id FK "FK composta -> designacao"
        numeric nota_inovacao
        numeric nota_mercado
        numeric nota_equipe
        numeric nota_total "somatório (RF11)"
        text parecer_descritivo "obrigatório no envio (RF10)"
        boolean status_rascunho "padrão true (RF25)"
        timestamptz atualizado_em
        timestamptz avaliado_em
    }

    banca {
        uuid id PK
        uuid plano_de_negocio_id UK, FK
        timestamptz data_horario "obrigatório"
        varchar link_reuniao "Google Meet (US24)"
        text observacoes
        timestamptz criado_em
    }

    projeto_ped {
        uuid id PK
        uuid plano_de_negocio_id UK, FK
        varchar titulo_projeto "obrigatório"
        varchar laboratorio_vinculado "obrigatório"
        varchar coordenador_pesquisa "obrigatório"
        varchar area_conhecimento
        timestamptz criado_em
    }
```

---

## 3. Dicionário de Dados Físico

### 3.1 Tabela `usuario`
Tabela base de autenticação e identificação unificada do sistema.

| Coluna | Tipo PostgreSQL | Nulo? | Padrão / Restrições | Descrição |
|---|---|---|---|---|
| `id` | `uuid` | Não | PK (`gen_random_uuid()`) | Identificador único universal da conta. |
| `nome` | `varchar(200)` | Não | — | Nome completo de exibição. |
| `email` | `varchar(254)` | Não | UNIQUE | E-mail corporativo/acadêmico. |
| `senha_hash` | `varchar(255)` | Sim | — | Hash seguro (bcrypt/argon2) para login interno. |
| `google_sub` | `varchar(255)` | Sim | UNIQUE | Sub permanente do Google OAuth 2.0. |
| `tipo_usuario` | `varchar(30)` | Não | CHECK in (`'GESTOR'`, `'AVALIADOR'`, `'EMPREENDEDOR'`) | Papel principal de acesso. |
| `ativo` | `boolean` | Não | `true` | Situação cadastral. |
| `criado_em` | `timestamptz` | Não | `now()` | Data de criação da conta. |
| `atualizado_em` | `timestamptz` | Não | `now()` | Data da última alteração de cadastro. |

---

### 3.2 Tabela `empreendedor`
Especialização para o proponente da ideia inovadora (Pessoa Física ou Jurídica).

| Coluna | Tipo PostgreSQL | Nulo? | Padrão / Restrições | Descrição |
|---|---|---|---|---|
| `id` | `uuid` | Não | PK (`gen_random_uuid()`) | Identificador do registro de empreendedor. |
| `usuario_id` | `uuid` | Não | UNIQUE, FK -> `usuario(id)` ON DELETE CASCADE | Conta de login associada (1:1). |
| `cpf_cnpj` | `varchar(18)` | Não | UNIQUE | CPF (para alunos/pessoas físicas) ou CNPJ (RN03). |
| `razao_social` | `varchar(200)` | Sim | — | Nome fantasia ou razão social da startup/empresa. |
| `telefone` | `varchar(20)` | Sim | — | Telefone / WhatsApp de contato. |
| `data_limite_cnpj` | `timestamptz` | Sim | — | Controle do prazo de 60 dias para formalização do CNPJ após aprovação (RN03). |
| `criado_em` | `timestamptz` | Não | `now()` | Data de cadastro. |

---

### 3.3 Tabela `avaliador`
Especialização para os membros da comissão julgadora e especialistas técnicos de mercado.

| Coluna | Tipo PostgreSQL | Nulo? | Padrão / Restrições | Descrição |
|---|---|---|---|---|
| `id` | `uuid` | Não | PK (`gen_random_uuid()`) | Identificador do registro de avaliador. |
| `usuario_id` | `uuid` | Não | UNIQUE, FK -> `usuario(id)` ON DELETE CASCADE | Conta de login associada (1:1). |
| `instituicao` | `varchar(150)` | Sim | — | Empresa, universidade ou polo tecnológico de origem. |
| `area_expertise`| `varchar(150)` | Sim | — | Domínio técnico (ex.: TIC, Agronegócio, Biotecnologia). |
| `biografia` | `text` | Sim | — | Mini-currículo ou resumo de qualificações. |
| `criado_em` | `timestamptz` | Não | `now()` | Data de credenciamento. |

---

### 3.4 Tabela `edital`
Chamadas públicas vigentes de incubação ou associação do PampaTec.

| Coluna | Tipo PostgreSQL | Nulo? | Padrão / Restrições | Descrição |
|---|---|---|---|---|
| `id` | `uuid` | Não | PK (`gen_random_uuid()`) | Identificador único do edital. |
| `numero_edital` | `varchar(30)` | Não | — | Identificador formal (ex.: `186/2015`, `271/2019`). |
| `ano` | `integer` | Não | — | Ano de publicação da chamada. |
| `titulo` | `varchar(255)` | Não | — | Título do processo seletivo. |
| `tipo_edital` | `varchar(30)` | Não | CHECK in (`'INCUBACAO'`, `'ASSOCIADA'`) | Modalidade da chamada pública. |
| `descricao` | `text` | Sim | — | Objeto, requisitos e cronograma. |
| `data_abertura` | `timestamptz` | Sim | — | Início do período de submissões. |
| `data_encerramento`| `timestamptz` | Sim | — | Término (ou nulo para fluxo contínuo). |
| `ativo` | `boolean` | Não | `true` | Se o edital está aceitando planos. |
| `criado_em` | `timestamptz` | Não | `now()` | Data de registro. |

---

### 3.5 Tabela `plano_de_negocio`
Entidade central de negócio do PEP: a proposta formal submetida pelo empreendedor.

| Coluna | Tipo PostgreSQL | Nulo? | Padrão / Restrições | Descrição |
|---|---|---|---|---|
| `id` | `uuid` | Não | PK (`gen_random_uuid()`) | Identificador único do plano. |
| `edital_id` | `uuid` | Não | FK -> `edital(id)` ON DELETE RESTRICT | Edital concorrente. |
| `empreendedor_id` | `uuid` | Não | FK -> `empreendedor(id)` ON DELETE RESTRICT | Empreendedor responsável pela submissão. |
| `titulo` | `varchar(255)` | Não | — | Nome da proposta / startup. |
| `resumo_executivo` | `text` | Não | — | Síntese do modelo de negócio e proposta de valor. |
| `potencial_poluidor` | `varchar(20)` | Não | CHECK in (`'BAIXO'`, `'MEDIO'`, `'ALTO'`) | Classificação de impacto ambiental do CONSEMA. |
| `status` | `varchar(30)` | Não | `SUBMETIDA`, CHECK in (`'SUBMETIDA'`, `'EM_MENTORIA'`, `'EM_AVALIACAO'`, `'AGENDADA_BANCA'`, `'APROVADA'`, `'REPROVADA'`) | Posição no funil do BPMN. |
| `submetido_em` | `timestamptz` | Não | `now()` | Momento da manifestação inicial (RF01). |
| `atualizado_em` | `timestamptz` | Não | `now()` | Última atualização do plano. |

> **Índice:** `(status)` — painel administrativo agrupado por fase (RF05).  
> **Documentos:** os arquivos do plano e anexos ficam na tabela `documento` (3.10), não mais em colunas de URL.

---

### 3.6 Tabela `mentoria`
Registros do **Loop de Mentoria**: feedbacks, orientações e solicitações de ajuste imutáveis.

| Coluna | Tipo PostgreSQL | Nulo? | Padrão / Restrições | Descrição |
|---|---|---|---|---|
| `id` | `uuid` | Não | PK (`gen_random_uuid()`) | Identificador do feedback de mentoria. |
| `plano_de_negocio_id` | `uuid` | Não | FK -> `plano_de_negocio(id)` ON DELETE CASCADE | Plano sob mentoria. |
| `autor_id` | `uuid` | Não | FK -> `usuario(id)` ON DELETE RESTRICT | Gestor ou mentor autor do comentário. |
| `comentario` | `text` | Não | — | Parecer com apontamentos e orientações (US22). |
| `data_hora_registro` | `timestamptz` | Não | `now()` | Timestamp imutável para auditoria interna (US23). |

---

### 3.7 Tabela `avaliacao`
Instrumento de consenso assíncrono emitido pelos avaliadores designados.

| Coluna | Tipo PostgreSQL | Nulo? | Padrão / Restrições | Descrição |
|---|---|---|---|---|
| `id` | `uuid` | Não | PK (`gen_random_uuid()`) | Identificador da avaliação. |
| `plano_de_negocio_id` | `uuid` | Não | FK -> `plano_de_negocio(id)` ON DELETE CASCADE | Plano avaliado. |
| `avaliador_id` | `uuid` | Não | FK -> `avaliador(id)` ON DELETE RESTRICT | Avaliador responsável. |
| `nota_inovacao` | `numeric(4,2)` | Sim | CHECK (`nota_inovacao BETWEEN 0 AND 10`) | Pontuação do critério de Inovação. |
| `nota_mercado` | `numeric(4,2)` | Sim | CHECK (`nota_mercado BETWEEN 0 AND 10`) | Pontuação de Potencial de Mercado. |
| `nota_equipe` | `numeric(4,2)` | Sim | CHECK (`nota_equipe BETWEEN 0 AND 10`) | Pontuação de Capacidade da Equipe. |
| `nota_total` | `numeric(5,2)` | Sim | CHECK (`nota_total BETWEEN 0 AND 30`) | Somatório das notas da rubrica (RF11), calculado ao finalizar. |
| `parecer_descritivo` | `text` | Sim | ver CHECK abaixo | Justificativa qualitativa, obrigatória no envio final (RF10). |
| `status_rascunho` | `boolean` | Não | `true` | `true` enquanto o avaliador está editando (RF25); `false` após submissão definitiva. |
| `atualizado_em` | `timestamptz` | Não | `now()` | Último salvamento do rascunho (retomada sem perda, RF25). |
| `avaliado_em` | `timestamptz` | Sim | — | Data/hora do envio final do parecer. |

> **Restrição de Unicidade:** `UNIQUE (plano_de_negocio_id, avaliador_id)` — Garante que um avaliador emita no máximo uma avaliação por proposta.  
> **Restrição de Designação (RF09):** `FOREIGN KEY (plano_de_negocio_id, avaliador_id) REFERENCES designacao_avaliador (plano_de_negocio_id, avaliador_id) ON DELETE RESTRICT` — só avaliadores designados para a proposta podem avaliá-la.  
> **Restrição de Envio Final (RF10/RF11/RF25):** `CHECK (status_rascunho OR (parecer_descritivo IS NOT NULL AND btrim(parecer_descritivo) <> '' AND nota_inovacao IS NOT NULL AND nota_mercado IS NOT NULL AND nota_equipe IS NOT NULL AND nota_total IS NOT NULL AND avaliado_em IS NOT NULL))`.  
> **Regra de Negócio:** Um plano de negócio só pode ser consolidado para decisão quando possuir entre **1 e 7 avaliações** finalizadas (`status_rascunho = false`).

---

### 3.8 Tabela `banca`
Evento síncrono de defesa verbal (*Pitch*) perante a comissão.

| Coluna | Tipo PostgreSQL | Nulo? | Padrão / Restrições | Descrição |
|---|---|---|---|---|
| `id` | `uuid` | Não | PK (`gen_random_uuid()`) | Identificador do agendamento da banca. |
| `plano_de_negocio_id` | `uuid` | Não | UNIQUE, FK -> `plano_de_negocio(id)` ON DELETE CASCADE | Plano agendado (relação 0..1). |
| `data_horario` | `timestamptz` | Não | — | Data e horário marcados para o pitch. |
| `link_reuniao` | `varchar(500)` | Não | — | Link da sala virtual (integração Google Agenda / Meet - US24). |
| `observacoes` | `text` | Sim | — | Orientações de conexão ou deliberação da banca. |
| `criado_em` | `timestamptz` | Não | `now()` | Data de convocação da banca. |

---

### 3.9 Tabela `projeto_ped`
Vínculo institucional acadêmico com laboratórios da UNIPAMPA para empresas associadas.

| Coluna | Tipo PostgreSQL | Nulo? | Padrão / Restrições | Descrição |
|---|---|---|---|---|
| `id` | `uuid` | Não | PK (`gen_random_uuid()`) | Identificador do vínculo de P&D. |
| `plano_de_negocio_id` | `uuid` | Não | UNIQUE, FK -> `plano_de_negocio(id)` ON DELETE CASCADE | Plano associado (relação 0..1). |
| `titulo_projeto` | `varchar(255)` | Não | — | Título do projeto acadêmico de P&D vinculado. |
| `laboratorio_vinculado`| `varchar(200)` | Não | — | Laboratório ou grupo de pesquisa da UNIPAMPA. |
| `coordenador_pesquisa` | `varchar(200)` | Não | — | Professor ou pesquisador responsável pelo convênio. |
| `area_conhecimento` | `varchar(150)` | Sim | — | Linha de pesquisa ou área CNPq. |
| `criado_em` | `timestamptz` | Não | `now()` | Data do registro. |

---

### 3.10 Tabela `documento`
Arquivos enviados para a proposta (plano de negócio e anexos). Cada envio é uma **versão imutável** (RF02).

| Coluna | Tipo PostgreSQL | Nulo? | Padrão / Restrições | Descrição |
|---|---|---|---|---|
| `id` | `uuid` | Não | PK (`gen_random_uuid()`) | Identificador da versão do documento. |
| `plano_de_negocio_id` | `uuid` | Não | FK -> `plano_de_negocio(id)` ON DELETE RESTRICT | Proposta à qual o documento pertence. |
| `tipo_documento` | `varchar(30)` | Não | CHECK in (`'PLANO_DE_NEGOCIO'`, `'DOCUMENTO_PESSOAL'`, `'COMPROVANTE'`, `'OUTRO'`) | Categoria do arquivo (valores provisórios, ver 1.2). |
| `versao` | `integer` | Não | CHECK (`versao >= 1`) | Número sequencial da versão dentro de (plano, tipo). |
| `nome_arquivo` | `varchar(255)` | Não | — | Nome original do arquivo enviado. |
| `caminho_armazenamento` | `varchar(500)` | Não | — | Chave/caminho no armazenamento de arquivos (não exposto diretamente ao navegador). |
| `mime_type` | `varchar(100)` | Não | — | Tipo do conteúdo (ex.: `application/pdf`). |
| `tamanho_bytes` | `bigint` | Não | CHECK (`tamanho_bytes > 0`) | Tamanho do arquivo. |
| `hash_sha256` | `char(64)` | Não | — | Hash do conteúdo, garante integridade da versão. |
| `enviado_por` | `uuid` | Não | FK -> `usuario(id)` ON DELETE RESTRICT | Usuário que fez o envio. |
| `enviado_em` | `timestamptz` | Não | `now()` | Momento do envio. |

> **Restrição de Unicidade:** `UNIQUE (plano_de_negocio_id, tipo_documento, versao)`.  
> **Versão vigente:** a de maior `versao` para cada (plano, tipo). Versões anteriores permanecem para auditoria.  
> **ON DELETE RESTRICT:** propostas com documentos não podem ser apagadas fisicamente (rastro de auditoria).

---

### 3.11 Tabela `historico_status`
Trilha *append-only* das etapas da proposta (linha do tempo do RF03 e rastreabilidade do RF07).

| Coluna | Tipo PostgreSQL | Nulo? | Padrão / Restrições | Descrição |
|---|---|---|---|---|
| `id` | `uuid` | Não | PK (`gen_random_uuid()`) | Identificador do evento. |
| `plano_de_negocio_id` | `uuid` | Não | FK -> `plano_de_negocio(id)` ON DELETE RESTRICT | Proposta movimentada. |
| `status_anterior` | `varchar(30)` | Sim | mesmo CHECK de `plano_de_negocio.status` | Etapa de origem (`NULL` no registro de criação). |
| `status_novo` | `varchar(30)` | Não | mesmo CHECK de `plano_de_negocio.status` | Etapa de destino. |
| `alterado_por` | `uuid` | Sim | FK -> `usuario(id)` ON DELETE RESTRICT | Responsável pela transição (`NULL` se automática). |
| `justificativa` | `text` | Sim | — | Motivo da movimentação. |
| `alterado_em` | `timestamptz` | Não | `now()` | Momento da transição. |

> **Restrição:** `CHECK (status_anterior IS DISTINCT FROM status_novo)`.  
> **Índice:** `(plano_de_negocio_id, alterado_em)` — montagem da linha do tempo.

---

### 3.12 Tabela `triagem`
Decisão formal do gestor na conferência documental (RF06). Uma proposta pode passar por várias triagens (após ajustes).

| Coluna | Tipo PostgreSQL | Nulo? | Padrão / Restrições | Descrição |
|---|---|---|---|---|
| `id` | `uuid` | Não | PK (`gen_random_uuid()`) | Identificador da triagem. |
| `plano_de_negocio_id` | `uuid` | Não | FK -> `plano_de_negocio(id)` ON DELETE RESTRICT | Proposta triada. |
| `gestor_id` | `uuid` | Não | FK -> `usuario(id)` ON DELETE RESTRICT | Gestor que decidiu. |
| `decisao` | `varchar(20)` | Não | CHECK in (`'APROVADA'`, `'AJUSTE_SOLICITADO'`, `'REPROVADA'`) | Resultado da conferência. |
| `justificativa` | `text` | Sim | ver CHECK abaixo | Fundamentação da decisão. |
| `realizada_em` | `timestamptz` | Não | `now()` | Momento da decisão. |

> **Restrição:** `CHECK (decisao = 'APROVADA' OR (justificativa IS NOT NULL AND btrim(justificativa) <> ''))` — ajuste e reprovação exigem justificativa.

---

### 3.13 Tabela `pendencia`
Itens de correção gerados por uma triagem com ajuste solicitado (RF04).

| Coluna | Tipo PostgreSQL | Nulo? | Padrão / Restrições | Descrição |
|---|---|---|---|---|
| `id` | `uuid` | Não | PK (`gen_random_uuid()`) | Identificador da pendência. |
| `triagem_id` | `uuid` | Não | FK -> `triagem(id)` ON DELETE RESTRICT | Triagem que originou a pendência. |
| `campo` | `varchar(100)` | Sim | — | Campo do formulário a corrigir (ex.: `resumo_executivo`). |
| `tipo_documento` | `varchar(30)` | Sim | mesmo CHECK de `documento.tipo_documento` | Documento a reenviar. |
| `descricao` | `text` | Não | — | O que precisa ser corrigido. |
| `resolvida_em` | `timestamptz` | Sim | — | Preenchido quando o empreendedor resolve (`NULL` = em aberto). |
| `criada_em` | `timestamptz` | Não | `now()` | Momento do apontamento. |

> **Restrição:** `CHECK (campo IS NOT NULL OR tipo_documento IS NOT NULL)` — toda pendência aponta um campo ou um documento.

---

### 3.14 Tabela `designacao_avaliador`
Atribuição formal de um avaliador a uma proposta, registrada antes da liberação para avaliação (RF08).

| Coluna | Tipo PostgreSQL | Nulo? | Padrão / Restrições | Descrição |
|---|---|---|---|---|
| `id` | `uuid` | Não | PK (`gen_random_uuid()`) | Identificador da designação. |
| `plano_de_negocio_id` | `uuid` | Não | FK -> `plano_de_negocio(id)` ON DELETE CASCADE | Proposta atribuída. |
| `avaliador_id` | `uuid` | Não | FK -> `avaliador(id)` ON DELETE RESTRICT | Avaliador designado. |
| `designado_por` | `uuid` | Não | FK -> `usuario(id)` ON DELETE RESTRICT | Gestor que fez a designação. |
| `designado_em` | `timestamptz` | Não | `now()` | Momento da designação. |
| `revogado_em` | `timestamptz` | Sim | — | Preenchido se a designação for revogada (`NULL` = ativa). |

> **Restrição de Unicidade:** `UNIQUE (plano_de_negocio_id, avaliador_id)` — alvo da FK composta de `avaliacao`.  
> **Controle de acesso (RF09):** o avaliador só enxerga propostas com designação ativa (`revogado_em IS NULL`).

---

## 4. Matriz de Atendimento aos Requisitos e Casos de Uso (SRS Grupo 03)

| Requisito (Wiki) | Regra / UC | Entidade(s) no Modelo | Como é Suportado |
|---|---|---|---|
| **RF01** | UC01 | `plano_de_negocio`, `historico_status` | Manifestação cria a proposta `SUBMETIDA` e o primeiro evento da linha do tempo. |
| **RF02** | UC02 | `documento` | Envio do plano e anexos como versões imutáveis com hash. |
| **RF03 / RF07** | UC03, UC05 | `plano_de_negocio` (`status`), `historico_status` | Etapa atual + linha do tempo com cada transição rastreável. |
| **RF04 / RF06** | UC06 | `triagem`, `pendencia` | Decisão justificada da triagem e pendências apontando campo ou documento. |
| **RF05** | — | `plano_de_negocio` (índice em `status`) | Painel agrupado por fase. |
| **RF08 / RF09** | — | `designacao_avaliador`, `avaliacao` (FK composta) | Designação formal e bloqueio de avaliação fora da atribuição. |
| **RF10 / RF11 / RF25** | UC10 | `avaliacao` | Parecer obrigatório no envio, somatório `nota_total` e rascunho recuperável (`status_rascunho = true`). |
| **RNF-RAS-01..03** | — | `historico_status`, `documento`, `triagem`, `mentoria` | Tabelas *append-only* com autor e timestamp. |
| **US22 / US23** | UC11 | `mentoria` | Registro imutável de orientações para auditoria e histórico de ajustes. |
| **US24** | UC07 | `banca` | Agendamento síncrono com data/hora e `link_reuniao`. |
| **RN01 / RN02** | — | `edital`, `plano_de_negocio` | Fluxo contínuo e não exclusivo por edital. |
| **RN04** | — | `edital` (`tipo_edital`), `projeto_ped` | Modalidade do edital define o fluxo; Associada exige `projeto_ped`. |
| **RN03** | — | `empreendedor` (`cpf_cnpj`, `data_limite_cnpj`) | Aceite de CPF com controle do prazo de 60 dias para formalização do CNPJ. |
| **Impacto Ambiental** | — | `plano_de_negocio` (`potencial_poluidor`) | Classificação obrigatória pelo CONSEMA (`BAIXO`, `MEDIO`, `ALTO`). |
| **Edital 271/2019** | UC13 | `projeto_ped` | Elo acadêmico com laboratório para Empresas Associadas. |
