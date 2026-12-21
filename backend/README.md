# Back-end — API PampaTec

API REST em **NestJS 12** (TypeScript 5, Express 5), com PostgreSQL via TypeORM.
Para subir o ambiente completo com Docker, veja o [README da raiz](../README.md).

## Arquitetura em camadas

O back-end é um monólito modular ([ADR-0002](../docs/architecture/decisions/0002-backend-modular.md)):
cada funcionalidade é um **módulo** NestJS e, dentro dele, o código é separado
em camadas. Cada camada só conversa com a camada logo abaixo:

```
HTTP ─▶ Controller ─▶ Service ─▶ Repository (TypeORM) ─▶ PostgreSQL
```

| Camada | Arquivo | Responsabilidade | Não deve conter |
|--------|---------|------------------|-----------------|
| Controller | `<modulo>.controller.ts` | Rotas, leitura de parâmetros e corpo (DTOs), código HTTP de sucesso, chamada ao service | Regras de negócio, acesso ao banco |
| Service | `<modulo>.service.ts` | Regras de negócio, orquestração, exceções HTTP do Nest (`NotFoundException`, `ConflictException`...) | `Request`/`Response` do Express |
| Repository / Entity | `<entidade>.entity.ts` + `Repository<T>` injetado no service | Mapeamento e acesso aos dados | Regras de negócio |
| DTO | `dto/*.dto.ts` | Formato e validação da entrada (`class-validator`) | Lógica |

## Estrutura de pastas

```
src/
├── main.ts              # Bootstrap: cria a aplicação, CORS e porta
├── app.module.ts        # Módulo raiz: banco e módulos de funcionalidade
├── common/              # Recursos transversais, aplicados a todas as rotas
│   ├── common.module.ts # Filtro de erros e ValidationPipe globais
│   └── filters/
│       └── http-exception.filter.ts
├── config/              # Leitura de variáveis de ambiente
├── database/            # Opções do TypeORM, DataSource da CLI e migrations
├── health/              # Verificação de funcionamento da API e do banco
├── auth/                # Autenticação (login, sessão por cookie, logout) e papéis
├── fluxo/               # Status da proposta: transições e histórico
├── manifestacao/        # Manifestação de interesse e editais
├── proposta/            # Rascunho, documentos e submissão da proposta
└── users/               # Acesso à tabela `usuario`, usado pela autenticação
test/                    # Testes e2e (*.e2e-spec.ts)
```

Testes unitários ficam ao lado do arquivo testado (`*.spec.ts`).

## Como criar um módulo

O exemplo usa um recurso fictício, `exemplos`; troque pelos nomes da sua
funcionalidade. A estrutura final fica assim:

```
src/exemplos/
├── dto/
│   └── criar-exemplo.dto.ts
├── exemplo.entity.ts
├── exemplos.controller.ts
├── exemplos.module.ts
├── exemplos.service.ts
└── exemplos.service.spec.ts
```

1. **DTO** — descreve e valida a entrada. Campos não declarados são rejeitados.

   ```ts
   export class CriarExemploDto {
     @IsString()
     @MinLength(3, { message: 'O nome deve ter pelo menos 3 caracteres.' })
     nome!: string
   }
   ```

2. **Entidade** — só se houver persistência.

   ```ts
   @Entity({ name: 'exemplos' })
   export class Exemplo {
     @PrimaryGeneratedColumn('uuid')
     id!: string

     @Column({ type: 'varchar', length: 120 })
     nome!: string
   }
   ```

3. **Service** — regras de negócio e acesso ao repositório.

   ```ts
   @Injectable()
   export class ExemplosService {
     constructor(
       @InjectRepository(Exemplo)
       private readonly exemplos: Repository<Exemplo>,
     ) {}

     criar(dto: CriarExemploDto): Promise<Exemplo> {
       return this.exemplos.save(this.exemplos.create(dto))
     }

     async buscar(id: string): Promise<Exemplo> {
       const exemplo = await this.exemplos.findOneBy({ id })
       if (!exemplo) throw new NotFoundException('Exemplo não encontrado.')
       return exemplo
     }
   }
   ```

4. **Controller** — fino: recebe, delega, devolve.

   ```ts
   @Controller('exemplos')
   export class ExemplosController {
     constructor(private readonly exemplosService: ExemplosService) {}

     @Post()
     criar(@Body() dto: CriarExemploDto) {
       return this.exemplosService.criar(dto)
     }

     @Get(':id')
     buscar(@Param('id', ParseUUIDPipe) id: string) {
       return this.exemplosService.buscar(id)
     }
   }
   ```

5. **Módulo** — liga as peças e registra a entidade.

   ```ts
   @Module({
     imports: [TypeOrmModule.forFeature([Exemplo])],
     controllers: [ExemplosController],
     providers: [ExemplosService],
   })
   export class ExemplosModule {}
   ```

6. **Registro**: importe o módulo em `app.module.ts`. Se houver entidade,
   adicione-a em `entities` e a migration em `migrations`, ambos em
   `src/database/database-options.ts`. O projeto não usa `synchronize`: toda
   mudança de schema vai em uma migration.
7. **Testes**: um `*.spec.ts` para as regras do service e, quando fizer
   sentido, um caso e2e em `test/`.

Não é preciso tratar erros nem validar entrada no controller: o filtro e o
`ValidationPipe` globais (`src/common/`) já fazem isso.

## Respostas de erro

Todas as respostas de erro têm o mesmo formato, produzido por
`src/common/filters/http-exception.filter.ts`:

```json
{
  "statusCode": 400,
  "message": ["Informe um e-mail válido."],
  "error": "Bad Request",
  "path": "/auth/login",
  "timestamp": "2026-11-08T19:44:56.257Z"
}
```

| Situação | Status | `message` |
|----------|--------|-----------|
| Corpo inválido ou com campo não declarado no DTO | 400 | Lista de mensagens |
| Exceção do Nest lançada no service (`NotFoundException`, `UnauthorizedException`...) | Status da exceção | Texto da exceção |
| Rota inexistente | 404 | `Cannot <MÉTODO> <rota>` |
| Erro inesperado | 500 | `Erro interno do servidor.` (o detalhe vai só para o log) |

## Autenticação e papéis

O login (senha ou Google) usa a tabela `usuario`. A sessão é um JWT em cookie
HttpOnly, que identifica o usuário. O papel (`usuario.tipo_usuario`) é um só
por usuário: `EMPREENDEDOR`, `GESTOR` ou `AVALIADOR`, os mesmos valores do
enum `TipoUsuario`. Não use outros nomes (ADMIN, MANAGER) para o mesmo papel.

Para proteger rotas, importe o `AuthModule` no módulo da funcionalidade e use
os guards nesta ordem:

```ts
@Controller('exemplos')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ExemplosController {
  @Get()
  listar(@Req() request: AuthenticatedRequest) {
    return this.exemplosService.listarDo(request.user.id) // qualquer usuário logado
  }

  @Post()
  @Roles(TipoUsuario.GESTOR) // só gestor; os demais recebem 403
  criar(@Body() dto: CriarExemploDto) {
    return this.exemplosService.criar(dto)
  }
}
```

| Situação | Status |
|----------|--------|
| Sem cookie, token inválido ou expirado | 401 |
| Logado, mas com papel não permitido na rota | 403 |

### Papéis e permissões

O que cada papel pode fazer segue a seção "Perfis de usuário e permissões" da
página Definições Gerais do MVP, na wiki:

| Papel | Operações |
|---|---|
| `EMPREENDEDOR` | Manifestação, proposta e documentos próprios, envio, consulta de status e pendências |
| `GESTOR` | Painel, triagem, designação de avaliadores, consolidação e decisão |
| `AVALIADOR` | Propostas designadas a ele, avaliação e rascunho |

Cada rota declara os papéis aceitos com `@Roles(...)`, como no exemplo acima;
nenhuma funcionalidade cria regra própria de papel. O que depende do vínculo
com a proposta (dono, avaliador designado) é conferido no serviço de cada
funcionalidade.

**Atribuição.** Toda conta nasce `EMPREENDEDOR`: o cadastro pelo Google grava
esse papel e o login recusa qualquer campo de papel no corpo (400). Não existe
rota que altere `tipo_usuario`, então ninguém promove a si mesmo. Gestor e
avaliador são atribuídos por quem administra o banco, depois que a pessoa já
entrou uma vez:

```sql
UPDATE usuario SET tipo_usuario = 'GESTOR'    WHERE email = 'pessoa@exemplo.com';
UPDATE usuario SET tipo_usuario = 'AVALIADOR' WHERE email = 'pessoa@exemplo.com';
-- Para retirar o papel:
UPDATE usuario SET tipo_usuario = 'EMPREENDEDOR' WHERE email = 'pessoa@exemplo.com';
-- Para bloquear o acesso:
UPDATE usuario SET ativo = false WHERE email = 'pessoa@exemplo.com';
```

A linha em `avaliador`, usada pelas designações, é criada na primeira vez que
o gestor designa o usuário.

**Sessão.** O token só identifica o usuário. A cada requisição o
`JwtAuthGuard` busca o usuário ativo no banco e usa o papel que está lá
(`AuthService.verifyToken`). Com isso:

- promoção e retirada de papel valem na requisição seguinte, sem novo login;
- usuário desativado ou apagado recebe 401, mesmo com token ainda no prazo;
- um papel escrito no token não concede nada.

O custo é uma consulta por requisição autenticada. O front lê o papel em
`GET /auth/me` ao carregar; depois de uma mudança de papel, a pessoa vê o menu
novo ao recarregar a página (as rotas antigas já respondem 403 antes disso).
O token vale por 8 horas, e sair não o invalida no servidor.

Um usuário existente só é vinculado a uma conta Google pelo e-mail se
ainda não tiver outra conta Google vinculada.

## Fluxo da proposta

O status de `plano_de_negocio` só muda pelo `FluxoService`, que também grava a
linha em `historico_status`, na mesma transação. Nenhum outro módulo deve
alterar o status nem escrever no histórico.

Os estados são os da página "Definições Gerais do MVP" da wiki:

| Estado | Significado |
|--------|-------------|
| RASCUNHO | Em preenchimento, ainda não submetida |
| SUBMETIDO | Enviada pelo empreendedor |
| EM_TRIAGEM | Em conferência administrativa |
| PENDENTE_CORRECAO | A triagem pediu ajuste de documentos ou de informações |
| EM_AVALIACAO | Disponibilizada à banca avaliadora |
| REPROVADO_TRIAGEM | Não aprovada na triagem |
| DECISAO_REGISTRADA | Avaliações consolidadas e decisão registrada internamente |
| RESULTADO_PUBLICADO | Resultado disponibilizado oficialmente ao empreendedor |

Matriz de transições (`fluxo/transicoes.ts`); qualquer par fora dela é recusado:

| De | Para | Quem | Condição |
|----|------|------|----------|
| RASCUNHO | SUBMETIDO | Empreendedor dono | — |
| SUBMETIDO | EM_TRIAGEM | Gestor | — |
| EM_TRIAGEM | EM_AVALIACAO | Gestor | — |
| EM_TRIAGEM | PENDENTE_CORRECAO | Gestor | Justificativa |
| EM_TRIAGEM | REPROVADO_TRIAGEM | Gestor | Justificativa |
| PENDENTE_CORRECAO | EM_TRIAGEM | Empreendedor dono | — |
| EM_AVALIACAO | DECISAO_REGISTRADA | Gestor | 1 a 7 avaliações finalizadas |
| DECISAO_REGISTRADA | RESULTADO_PUBLICADO | Gestor | — |

REPROVADO_TRIAGEM e RESULTADO_PUBLICADO são finais. Registrar a decisão e
publicar o resultado são movimentações distintas: a decisão (selecionada ou
não) é guardada à parte do estado.

Não existe rota genérica para mudar o status. Cada transição entra pela rota
da própria funcionalidade (submissão, triagem, decisão), que valida as suas
regras e chama o `FluxoService`. A única rota do módulo é
`GET /propostas/:id/historico`, a linha do tempo, para o gestor e para o dono.

O `FluxoService` recusa a transição com estas exceções:

| Situação | Status |
|----------|--------|
| Transição fora da tabela, ou registro da decisão sem avaliações suficientes | 409 |
| Papel que não pode fazer a transição | 403 |
| Justificativa ausente em PENDENTE_CORRECAO ou REPROVADO_TRIAGEM | 400 |
| Proposta inexistente ou de outro empreendedor | 404 |

Rascunho não gera histórico: a submissão é o primeiro evento, com
`status_anterior` vazio. O banco recusa `UPDATE` e `DELETE` em
`historico_status`.

Para mudar o status dentro de uma operação, importe o `FluxoModule` e passe o
`manager` da sua transação:

```ts
await this.dataSource.transaction(async (manager) => {
  // ...grava os dados da operação com `manager`...
  await this.fluxoService.transicionar(
    { planoId, para: StatusProposta.EM_AVALIACAO, usuario },
    manager,
  )
})
```

## Proposta: rascunho, documentos e submissão

A proposta (`plano_de_negocio`) nasce de uma manifestação do empreendedor e
fica em `RASCUNHO` até ser enviada. Todas as rotas exigem login.

| Rota | Quem | O que faz |
|------|------|-----------|
| `GET /empreendedores/eu` | Empreendedor | Dados de empreendedor do usuário, ou `null` antes da primeira proposta |
| `POST /propostas` | Empreendedor | Cria o rascunho a partir de `manifestacaoId` |
| `GET /propostas` | Gestor | Painel: propostas enviadas, paginadas (ver abaixo) |
| `GET /propostas/minhas` | Empreendedor | Propostas do usuário |
| `GET /propostas/formulario` | Qualquer usuário | Seções e perguntas do plano de negócio |
| `GET /propostas/:id` | Dono, gestor ou avaliador designado | Campos, respostas e a versão atual de cada documento |
| `GET /propostas/:id/status` | Dono ou gestor | Etapa e status atuais (ver abaixo) |
| `PATCH /propostas/:id` | Dono | Salva o rascunho; aceita campos em branco |
| `POST /propostas/:id/documentos` | Dono | Anexa um arquivo (`multipart/form-data`: `arquivo` e `tipoDocumento`) |
| `GET /propostas/:id/documentos/:documentoId` | Dono, gestor ou avaliador designado | Baixa o arquivo |
| `POST /propostas/:id/submissao` | Dono | Envia a proposta |

Regras:

- **Primeira proposta.** `POST /propostas` cria também o registro em
  `empreendedor`; por isso exige `cpfCnpj` (validado pelos dígitos
  verificadores) quando o usuário ainda não tem esse registro.
- **Uma proposta por manifestação.** A segunda tentativa recebe 409.
- **Edição.** O dono altera campos e anexos só em `RASCUNHO` e
  `PENDENTE_CORRECAO`; nos demais status a resposta é 409.
- **Perguntas.** O formulário está em `proposta/formulario.ts`: seis seções
  (Contato, O Negócio, Análise de Mercado, Produto ou Serviço, Gestão de
  Pessoas e Plano Financeiro), com os textos do formulário de plano de
  negócio que o PampaTec usa hoje, mais o resumo executivo e o potencial
  poluidor. Título, resumo executivo e potencial poluidor têm coluna
  própria; as demais respostas ficam na coluna `respostas` (jsonb), pela
  chave da pergunta. Para acrescentar ou alterar uma pergunta basta editar
  esse arquivo; a tela é montada a partir de `GET /propostas/formulario`.
- **Salvamento.** `PATCH` recebe `titulo`, `resumoExecutivo`,
  `potencialPoluidor` e `respostas` (`{ "chave": "texto" }`). Só as chaves
  enviadas mudam; `null` apaga a resposta. Chave desconhecida, valor que não
  é texto ou texto acima do limite da pergunta respondem 400. A tela salva
  sozinha a cada 60 segundos quando há alteração.
- **Submissão.** Exige todas as perguntas obrigatórias e os
  documentos obrigatórios (`DOCUMENTOS_OBRIGATORIOS`, em
  `proposta/documentos.ts`: plano de negócio e documento pessoal). Se faltar
  algo, responde 400 com a lista do que falta e nada muda. `RASCUNHO` vira
  `SUBMETIDO`; `PENDENTE_CORRECAO` volta para `EM_TRIAGEM`. A mudança de
  status é feita pelo `FluxoService`, na mesma transação.
- **Documentos.** Aceita PDF, PNG e JPEG de até 10 MB; o formato é conferido
  pelo conteúdo, não pela extensão. Cada envio é uma versão nova em
  `documento` (com hash SHA-256); versões anteriores não são alteradas.
- **Gestor.** Consulta a proposta e os documentos só depois do envio;
  rascunho responde 404.
- **Proposta de outro usuário** responde 404, como se não existisse.

### Painel do gestor

`GET /propostas?pagina=1&porPagina=20` lista as propostas já enviadas, da
mais recente para a mais antiga. Rascunhos não aparecem. Só o perfil
`GESTOR` acessa; os demais recebem 403.

```json
{
  "itens": [
    {
      "id": "…",
      "titulo": "Irrigação inteligente",
      "empreendedor": "Lucas Almeida",
      "edital": { "id": "…", "numeroEdital": "001/2026", "titulo": "Edital de Incubação" },
      "etapa": { "id": "TRIAGEM", "rotulo": "Triagem" },
      "status": "SUBMETIDO",
      "submetidoEm": "2026-11-12T15:00:00.000Z",
      "atualizadoEm": "2026-11-12T15:00:00.000Z"
    }
  ],
  "total": 1,
  "pagina": 1,
  "porPagina": 20
}
```

`pagina` começa em 1 e `porPagina` vai de 1 a 100 (padrão 20); valor fora
disso, ou que não seja número inteiro, responde 400. Página além do fim
devolve `itens` vazio com o `total` correto.

### Triagem

Só o perfil `GESTOR` acessa; os demais recebem 403.

| Rota | O que faz |
|------|-----------|
| `GET /propostas/:id/triagem` | Checklist dos documentos, base tecnológica declarada e as triagens já registradas, com as pendências |
| `POST /propostas/:id/triagem/inicio` | O gestor assume a conferência: `SUBMETIDO` vira `EM_TRIAGEM` |
| `POST /propostas/:id/triagem` | Registra a decisão e move a proposta |
| `GET /propostas/:id/pendencias` | Pendências da proposta; também para o empreendedor dono |

Corpo da decisão:

```json
{
  "decisao": "AJUSTE_SOLICITADO",
  "elegivelBaseTecnologica": true,
  "justificativa": "Há dois pontos a corrigir.",
  "pendencias": [
    { "tipoDocumento": "DOCUMENTO_PESSOAL", "descricao": "O arquivo está ilegível." },
    { "campo": "segmentoDeClientes", "descricao": "Detalhar o público-alvo." }
  ]
}
```

| `decisao` | Status seguinte | Justificativa |
|-----------|-----------------|---------------|
| `APROVADA` | `EM_AVALIACAO` | opcional |
| `AJUSTE_SOLICITADO` | `PENDENTE_CORRECAO` (o empreendedor corrige e reenvia) | obrigatória |
| `REPROVADA` | `REPROVADO_TRIAGEM` | obrigatória |

Regras:

- **Só em triagem.** A decisão exige a proposta em `EM_TRIAGEM`; em qualquer
  outro status responde 409, e nada é gravado.
- **Elegibilidade (RN01).** `elegivelBaseTecnologica` é obrigatório; proposta
  que não é de base tecnológica não pode ser aprovada (400).
- **Registro.** Cada decisão vira uma linha em `triagem`, com o gestor, a
  elegibilidade e a justificativa; a mudança de status e o histórico são
  feitos pelo `FluxoService`, na mesma transação. Depois de um reenvio, a
  proposta volta para `EM_TRIAGEM` e recebe uma nova triagem; as anteriores
  continuam registradas.
- **Pendências (RF04).** Solicitar correção exige ao menos uma pendência
  (até 30), e só essa decisão as aceita. Cada uma aponta um `campo` do
  formulário (chave de `proposta/formulario.ts`) ou um `tipoDocumento`, com
  a `descricao` do que corrigir, e fica em `pendencia`, ligada à triagem.
  O empreendedor as consulta em `GET /propostas/:id/pendencias`, que não
  mostra quem triou nem a elegibilidade. O reenvio não fecha a pendência:
  ela recebe `resolvida_em` quando o gestor registra a triagem seguinte, isto
  é, depois de conferir a correção.
- **Checklist.** `exigencias`, na consulta da triagem, lista cada documento
  obrigatório do edital (`DOCUMENTOS_OBRIGATORIOS`) e os opcionais enviados,
  com o arquivo atual e se há pendência em aberto para ele.
- **Rascunho** não entrou no processo: as rotas respondem 404.

### Designação de avaliadores

Só o perfil `GESTOR` acessa; os demais recebem 403.

| Rota | O que faz |
|------|-----------|
| `GET /avaliadores` | Usuários ativos com perfil de avaliador |
| `GET /propostas/:id/avaliadores` | Avaliadores designados para a proposta |
| `POST /propostas/:id/avaliadores` | Designa um avaliador (`{ "usuarioId": "…" }`) |
| `DELETE /propostas/:id/avaliadores/:usuarioId` | Remove a designação |

As três rotas da proposta devolvem a lista atualizada:

```json
{
  "editavel": true,
  "minimo": 1,
  "maximo": 7,
  "avaliadores": [
    {
      "usuarioId": "…",
      "nome": "Ana Souza",
      "email": "ana@exemplo.com",
      "designadoEm": "2026-11-13T15:00:00.000Z",
      "designadoPor": "Marta Andrade",
      "avaliacao": "NAO_INICIADA"
    }
  ]
}
```

Regras:

- **Só em avaliação.** Designar e remover exigem a proposta em
  `EM_AVALIACAO` (ou seja, aprovada na triagem); nos demais status respondem
  409. A consulta funciona em qualquer status, com `editavel: false`.
- **Quem pode ser designado.** Usuário ativo com perfil `AVALIADOR`; outro
  usuário responde 404. O registro em `avaliador` é criado na primeira
  designação, se ainda não existir.
- **Sem duplicata e até 7.** O mesmo avaliador não é designado duas vezes
  para a mesma proposta (409), e a proposta aceita no máximo 7 avaliadores
  (409), que é o limite de avaliações da decisão final.
- **Remoção.** Não apaga a linha de `designacao_avaliador`: preenche
  `revogado_em`. Designar de novo o mesmo avaliador reativa a linha. Quem já
  enviou a avaliação não pode ser removido (409).
- **`avaliacao`** indica se o avaliador ainda não começou (`NAO_INICIADA`),
  salvou rascunho (`RASCUNHO`) ou enviou (`FINALIZADA`).

A designação ativa é o que dá ao avaliador acesso à proposta (RF09).

### Acesso do avaliador

O avaliador só acessa as propostas para as quais tem designação ativa.

| Rota | O que faz |
|------|-----------|
| `GET /avaliador/propostas` | Propostas designadas ao avaliador da sessão, com a situação da avaliação dele |
| `GET /propostas/:id` | Dados da proposta, se houver designação ativa |
| `GET /propostas/:id/documentos/:documentoId` | Arquivo da proposta, com a mesma verificação |

A verificação fica em `AcessoDoAvaliadorService.exigirDesignacao(planoId,
usuario, manager?)` (`avaliadores/acesso.service.ts`), exportado pelo
`AvaliadoresModule` para ser reutilizado pelas operações de avaliação. Ela
considera a identidade da sessão, o perfil `AVALIADOR` e a designação sem
`revogado_em`, e é feita a cada requisição: remover a designação tira o
acesso na hora.

| Situação | Resposta |
|----------|----------|
| Sem sessão válida | 401 |
| Avaliador sem designação ativa para a proposta | 403 |
| Proposta inexistente, pedida por avaliador | 403, com a mesma mensagem |
| Documento que não é da proposta designada | 404 |

A resposta 403 traz só a mensagem padrão de erro, sem dados da proposta, e
não diferencia proposta inexistente de proposta de outro avaliador. O
avaliador não acessa status, histórico, triagem, pendências nem a lista de
avaliadores, e não altera a proposta.

### Avaliação

O avaliador designado registra notas por critério e o parecer. Só o perfil
`AVALIADOR` acessa, e sempre com designação ativa para a proposta (403 sem
ela).

| Rota | O que faz |
|------|-----------|
| `GET /propostas/:id/avaliacao` | Rubrica, a avaliação do próprio avaliador (se houver) e `podeAvaliar` |
| `PUT /propostas/:id/avaliacao` | Salva o rascunho: notas e parecer podem estar incompletos |
| `POST /propostas/:id/avaliacao` | Envio definitivo: todas as notas e o parecer |

```json
{
  "notas": { "inovacao": 5, "modeloNegocio": 3, "equipe": 4, "impacto": 4, "viabilidade": 4 },
  "parecer": "Proposta consistente, com equipe complementar."
}
```

- **Rubrica.** Fica em `avaliacao/rubrica.ts` e é devolvida pela API; a
  tela é montada a partir dela. São cinco critérios (Inovação e Diferencial,
  Modelo de Negócio, Equipe, Impacto e Sustentabilidade, Viabilidade de
  Mercado), cada um com nota inteira de 0 a 5 e peso de 20%, como na
  documentação de requisitos e no protótipo. A avaliação grava o
  identificador da rubrica usada (`rubrica_id`).
- **Cálculo.** A pontuação total é a soma de nota × peso (de 0 a 5),
  calculada no backend; um total enviado pelo cliente é recusado.
- **Validação.** Faltar critério, nota fora de 0 a 5, nota não inteira,
  critério desconhecido, parecer em branco ou acima de 2.000 caracteres
  respondem 400, com a lista do que corrigir.
- **Quando.** Só com a proposta em `EM_AVALIACAO`; fora disso, 409.
- **Uma por avaliador.** A avaliação enviada não muda mais e uma segunda
  tentativa responde 409, inclusive em envios simultâneos (chave única por
  proposta e avaliador).
- **Rascunho (RF25).** `PUT` aceita o mesmo corpo com campos faltando:
  confere só o tipo e os limites do que veio. Há um rascunho por avaliador e
  proposta (a mesma linha de `avaliacao`, com `status_rascunho`), e cada
  salvamento o substitui pelo que foi enviado; critério que não veio fica em
  branco. O total só aparece quando todos os critérios têm nota. A consulta
  devolve o rascunho para a tela continuar de onde parou. Salvar rascunho
  não finaliza, não contorna a validação do envio e não altera avaliação já
  enviada (409). Rascunho não conta como avaliação: fica fora da
  consolidação, e o avaliador que só tem rascunho ainda pode ser removido.
- **Leitura.** O avaliador consulta a própria avaliação depois de enviada;
  ele não vê a dos outros.
- **Consolidação.** `AvaliacaoService.finalizadasDaProposta(planoId)` devolve
  só as avaliações finalizadas; é o que o módulo `resultado/` usa.

### Consolidação das avaliações e decisão

Depois das avaliações, o gestor consulta as notas e os pareceres da banca,
confere os mínimos e registra a decisão (RF12, RF13). O módulo é o
`resultado/`, e as duas rotas são só do gestor.

| Rota | O que faz |
|---|---|
| `GET /propostas/:id/consolidacao` | Avaliadores da banca com a situação de cada avaliação, notas e pareceres das finalizadas, médias, conferência dos mínimos, `podeDecidir`, `impedimento` e a decisão, se já existir |
| `POST /propostas/:id/decisao` | Registra a decisão e leva a proposta a `DECISAO_REGISTRADA` |

```json
{ "decisao": "NAO_SELECIONADA", "justificativa": "Mercado restrito à região." }
```

- **Método de consolidação.** Média aritmética de cada critério entre as
  avaliações finalizadas; a pontuação total é a soma de média × peso (de 0 a
  5). O método foi aprovado pelo grupo para o MVP e fica em
  `resultado/consolidacao.ts`. Rascunhos não entram, e o gestor não vê as
  notas nem o parecer de um rascunho.
- **RN06.** A proposta precisa atingir pelo menos 50% da pontuação total e
  50% da nota máxima em cada critério; exatamente 50% atende. A comparação
  usa as somas das notas, e não as médias arredondadas, para que o
  arredondamento não aprove nem reprove ninguém. Abaixo do mínimo, a
  proposta não pode ser `SELECIONADA` (409); pode ser `NAO_SELECIONADA`.
- **RN02.** Cada proposta é decidida por si: não há limite de propostas
  selecionadas nem comparação entre elas.
- **Condições.** A decisão exige proposta em `EM_AVALIACAO`, de 1 a 7
  avaliações finalizadas e nenhum avaliador designado com avaliação
  pendente (o gestor espera o envio ou remove a designação). Fora disso,
  409, com o motivo; a consulta devolve o mesmo motivo em `impedimento`.
- **Justificativa.** Obrigatória em `NAO_SELECIONADA` (400 sem ela);
  opcional em `SELECIONADA`. No máximo 5000 caracteres.
- **O que fica gravado.** A tabela `decisao` guarda o resultado, a
  justificativa, a pontuação total, a média de cada critério, se os mínimos
  foram atingidos, a rubrica, os ids das avaliações usadas, quem decidiu e
  quando. O cálculo é refeito no servidor; nada dele vem do cliente.
- **Uma decisão por proposta.** Não há rota para alterar ou apagar: uma
  segunda tentativa responde 409. Revisão de decisão depende de um
  procedimento que ainda não foi definido.
- **Fluxo.** O registro e a mudança de status acontecem na mesma transação,
  pelo `FluxoService`.
- **Sigilo.** O empreendedor vê só o status `DECISAO_REGISTRADA`
  ("Aguardando resultado"). A decisão e a justificativa ficam na tabela
  `decisao` e não vão para o histórico de status, que ele consulta. A
  publicação é outra tarefa.

### Consulta de etapa e status

`GET /propostas/:id/status` devolve a situação atual da proposta, lida do
que o `FluxoService` gravou:

```json
{
  "id": "…",
  "titulo": "Irrigação inteligente",
  "status": "PENDENTE_CORRECAO",
  "etapa": "TRIAGEM",
  "etapas": [
    { "id": "PREENCHIMENTO", "rotulo": "Preenchimento", "situacao": "CONCLUIDA" },
    { "id": "TRIAGEM", "rotulo": "Triagem", "situacao": "ATUAL" },
    { "id": "AVALIACAO", "rotulo": "Avaliação", "situacao": "PENDENTE" },
    { "id": "RESULTADO", "rotulo": "Resultado", "situacao": "PENDENTE" }
  ],
  "justificativa": "Reenviar o documento pessoal.",
  "atualizadoEm": "2026-11-12T15:00:00.000Z"
}
```

A etapa de cada status está em `fluxo/etapas.ts`. `justificativa` e
`atualizadoEm` vêm da última movimentação do histórico. O acesso segue a
regra das demais consultas: o empreendedor só vê as suas propostas (as
outras respondem 404) e o gestor só vê as já enviadas.

Os arquivos ficam em disco, na pasta de `UPLOAD_DIR` (padrão: `uploads`, ao
lado de onde a API é executada). No `compose.yaml` essa pasta é o volume
`uploads_data`.

## Segurança

Proteções gerais, aplicadas a todas as rotas pelo `CommonModule` (por isso
valem também nos testes, que montam a aplicação sem o `main.ts`).

| Proteção | Onde | Comportamento |
|---|---|---|
| Origem das requisições | `common/seguranca/origem.middleware.ts` | `POST`, `PUT`, `PATCH` e `DELETE` com `Origin` fora de `FRONTEND_ORIGIN` respondem **403**. Sem `Origin`, vale o `Sec-Fetch-Site` informado pelo navegador. |
| Cabeçalhos | `helmet`, no `CommonModule` | `X-Frame-Options: DENY`, `Content-Security-Policy` com `frame-ancestors 'none'`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer` e `Cache-Control: no-store`. Com `COOKIE_SECURE=true`, também `Strict-Transport-Security`. |
| Limite geral | `common/seguranca/limite-de-requisicoes.middleware.ts` | Mais de `LIMITE_REQUISICOES_POR_MINUTO` (padrão 600) do mesmo endereço responde **429** com `Retry-After`. |
| Texto invisível | `SemByteNuloPipe` e `semInvisiveis` (`common/texto.ts`) | Caracteres invisíveis e de controle de direção são **removidos** de corpo, consulta e parâmetros, e do nome dos arquivos enviados. |
| Dados aninhados | `SemByteNuloPipe` | Mais de 20 níveis de objetos e listas respondem **400**. |
| Senha fora do fluxo principal | `auth/verificador-de-senha.service.ts` | O bcrypt roda em dois processos auxiliares (`worker_threads`); com 100 verificações em espera, ou se um desses processos falhar, o login responde **503** (não conta como senha errada). |

### Limites de uso

| Limite | Valor | Resposta ao atingir |
|---|---|---|
| Versões de um mesmo documento da proposta | 10 (`MAX_VERSOES_POR_DOCUMENTO`) | 409 |
| Arquivos por proposta, somando todos os tipos | 20 (`MAX_ARQUIVOS_POR_PROPOSTA`) | 409 |
| Manifestações do mesmo usuário em um edital | 10 (`LIMITE_MANIFESTACOES_POR_EDITAL`; 0 desliga) | 409 |
| Requisições por minuto do mesmo endereço | 600 (`LIMITE_REQUISICOES_POR_MINUTO`; 0 desliga) | 429 |
| Tentativas de login com senha errada | 5 por conta e 30 por endereço, em 15 minutos | 429 |

Os valores são provisórios: a tarefa pede que sejam definidos com a equipe.
Ao atingir um teto de documentos, os arquivos já enviados continuam valendo.
Os tetos de documentos valem por rodada de edição: quando o gestor pede
ajuste, a contagem recomeça, para que o teto nunca impeça de atender ao
pedido.

### Configuração

| Variável | Padrão | Para que serve |
|---|---|---|
| `JWT_SECRET` | sem padrão | Assina a sessão. A API **não inicia** se estiver ausente, tiver menos de 32 caracteres ou for o valor de exemplo. |
| `COOKIE_SECURE` | `true` em produção | Cookie só por HTTPS e envio do HSTS. Use `false` para rodar em HTTP local. |
| `TRUST_PROXY` | `0` | Quantos proxies ficam entre o navegador e a API. Com servidor de borda, use `1`. |
| `FRONTEND_ORIGIN` | `http://localhost:4173` | Origens aceitas no CORS e nas operações de escrita, separadas por vírgula. |

Gere o segredo com:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

**Atrás de proxy ou servidor de borda.** Sem `TRUST_PROXY`, a API enxerga o
endereço do proxy em todas as requisições: 30 senhas erradas de pessoas
diferentes bloqueariam o login de todos, e o limite geral seria dividido por
todo mundo. Com o número de saltos declarado, cada pessoa é contada pelo seu
endereço. O valor é um número, e não "confiar em todos", porque assim só o
endereço acrescentado pelo proxy é aceito; o que o cliente escrever no
cabeçalho `X-Forwarded-For` é ignorado.

**Publicação em HTTPS.** Defina `COOKIE_SECURE=true`, `TRUST_PROXY=1` e
`FRONTEND_ORIGIN`/`FRONTEND_URL` com o endereço `https://`. O `compose.yaml`
publica as portas só em `127.0.0.1`: o servidor de borda alcança a API por
ali e a porta HTTP não fica exposta à rede.

### Escolhas e o que ficou de fora

- **Origem em vez de token anti-CSRF:** o front já fala com a API por
  `fetch` com cookie; conferir a origem protege todas as rotas de escrita
  sem mudar nenhuma tela. Cliente que não é navegador não envia `Origin`
  nem carrega o cookie de ninguém, por isso continua aceito.
- **Remover, e não recusar, o texto invisível:** texto colado de editores
  traz esses caracteres sem a pessoa saber; recusar daria um erro que ela
  não conseguiria resolver. A junção de largura zero é mantida dentro de
  emoji composto.
- **Histórico sem identificador:** `GET /propostas/:id/historico` devolve
  só o nome de quem movimentou. Nenhuma tela usava o identificador.
- **Contagens em memória:** os limites de login e de requisições valem por
  instância da API e zeram quando ela reinicia.
- **Fora do escopo:** antivírus ou inspeção do conteúdo dos documentos,
  revogação da sessão no servidor ao sair, mudança na regra de vínculo de
  contas do Google e PKCE.

## Executar sem Docker

Pré-requisitos: Node.js 24 e um PostgreSQL acessível.

```bash
npm ci
cp .env.example .env    # ajuste DATABASE_* (ex.: DATABASE_HOST=localhost) e gere o JWT_SECRET (ver "Segurança")
npm run build
node --env-file=.env dist/main.js
```

O projeto não carrega o `.env` sozinho; fora do Docker use `--env-file`.

## Testes

```bash
npm run typecheck   # verificação de tipos, incluindo os testes
npm test            # unitários (src/**/*.spec.ts)
npm run test:e2e    # e2e (test/**/*.e2e-spec.ts) — não precisam de banco
```

Os testes usam **vitest**, **supertest** e `@nestjs/testing`. Evidências de
validação ficam em [`docs/validation/`](../docs/validation/).
