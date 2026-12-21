# Portal de Editais PampaTec

O portal acompanha a seleção de projetos nos editais de incubação e associação do PampaTec. Cada proposta passa por pessoas diferentes antes da decisão. O sistema reúne documentos, pendências, notas e pareceres para que cada participante saiba em que etapa a proposta está e quem precisa agir.

## O que foi entregue

| Perfil | O que faz no portal |
| --- | --- |
| Empreendedor | Consulta editais, registra interesse, preenche a proposta, anexa documentos, corrige pendências e acompanha o resultado publicado. |
| Gestor | Cadastra e gerencia editais, define a rubrica, faz a triagem, solicita correções, designa avaliadores, consolida as avaliações e publica a decisão. |
| Avaliador | Consulta as propostas que recebeu, salva avaliações em rascunho e envia notas por critério e parecer. |

A página de editais tem busca por nome. O gestor também pode filtrar por situação e período de inscrições. O formulário exige data de abertura para novos editais. A data de encerramento é opcional para editais de fluxo contínuo.

Cada edital pode definir critérios, pesos, escalas de nota, pontuação máxima e nota mínima de aprovação. Na consolidação, o sistema usa apenas avaliações finalizadas. A proporção entre a nota mínima e a pontuação máxima do edital também vale para cada critério. Para editais sem mínimo configurado, o padrão é 50%.

O sino avisa o gestor sobre novas propostas, propostas liberadas para designação e avaliações finalizadas. O avaliador recebe avisos de designação, e o empreendedor recebe o aviso de publicação do resultado. Cada aviso leva à seção correspondente da proposta. A opção de modo escuro fica no cabeçalho e no login, com preferência salva no navegador.

## Arquitetura

```mermaid
flowchart LR
    navegador["Navegador"]
    subgraph ec2["Amazon EC2 — Ubuntu"]
    nginx["Nginx"]
    subgraph compose["Docker Compose"]
    front["Frontend React"]
    api["API NestJS"]
    db[("PostgreSQL")]
    anexos[("Volume de anexos")]
    redis["Redis — rede interna"]
    end
    end
    navegador -->|HTTPS| nginx
    nginx -->|Páginas| front
    nginx -->|/api/| api
    api --> db
    api --> anexos
```

- **Frontend** em `frontend/`. React e TypeScript com Vite, React Router para navegação, Axios para chamadas HTTP e TanStack Query para consultas e cache no navegador.
- **Backend** em `backend/`. API REST em NestJS e TypeScript, com módulos para autenticação, editais, propostas, triagem, avaliação, decisão e notificações. A API valida os dados, os papéis e o acesso a cada proposta.
- **Persistência** em PostgreSQL 18 com TypeORM. A aplicação usa migrations para evoluir o schema. O Compose mantém os volumes `postgres_data` para o banco e `uploads_data` para os documentos. O Redis também sobe na rede interna do Compose. Sessões e notificações não dependem dele.
- **Autenticação** por e-mail e senha ou Google. As senhas locais usam bcrypt, e a sessão usa JWT em cookie `HttpOnly`. Cada conta tem um único papel. O avaliador só acessa propostas designadas, e o empreendedor só acessa as próprias propostas.

A documentação técnica está no [README do backend](backend/README.md), na [visão de arquitetura](docs/architecture/overview.md) e no [modelo relacional](docs/database/modelo-relacional.md). As regras de avaliação por edital e de publicação desta entrega estão descritas neste README.

## Executar localmente

### 1. Preparar o ambiente

Instale o Docker com o Compose v2 e abra um terminal na raiz do repositório. O Docker Desktop atende ao fluxo no Windows. O Node.js 24 é necessário para rodar Vite ou os testes diretamente no computador. Os builds em Docker usam Node.js 24.22.1.

No PowerShell, crie o arquivo de configuração uma vez:

```powershell
Copy-Item .env.example .env
docker run --rm node:24.22.1-bookworm-slim node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

No Linux ou macOS, use `cp .env.example .env` para copiar o modelo. Edite o `.env`:

- Defina uma senha própria em `POSTGRES_PASSWORD` e copie a saída do comando de geração para `JWT_SECRET`. A API exige um segredo próprio de pelo menos 32 caracteres.
- Mantenha os endereços do modelo para a execução local. As origens permitidas incluem `http://localhost:4173` e `http://localhost:5173`.
- Para entrar com Google, preencha `GOOGLE_CLIENT_ID` e `GOOGLE_CLIENT_SECRET` e cadastre `http://localhost:3000/auth/google/callback` como URI de redirecionamento autorizada. O login por senha funciona sem configurar o Google. [Documentação do Google OAuth](https://developers.google.com/identity/protocols/oauth2/web-server)

Guarde o `.env` fora do controle de versão. As variáveis públicas `VITE_*` entram no bundle do frontend.

### 2. Subir e conferir os serviços

```bash
docker compose config --quiet
docker compose up -d --build --wait
docker compose ps
```

Abra [o portal local](http://localhost:4173/login). A API atende em [localhost:3000](http://localhost:3000/health). O endereço [localhost:3000/health/database](http://localhost:3000/health/database) deve retornar `{"status":"ok"}`. Para conferir o Redis, rode `docker compose exec redis redis-cli ping` e espere `PONG`.

Para desenvolver no frontend com recarregamento automático, mantenha a API do Compose em execução e rode, em outro terminal:

```bash
cd frontend
npm ci
npm run dev -- --port 5173 --strictPort
```

Acesse [localhost:5173](http://localhost:5173/login). Se mudar a porta, inclua a origem correspondente em `FRONTEND_ORIGIN` e recrie a API. Use `localhost` de forma consistente entre o portal e a API. O retorno do Google usa o endereço configurado em `FRONTEND_URL`, que no modelo aponta para a porta 4173.

### 3. Criar contas de teste

Um banco novo vem sem usuários e sem editais de demonstração. O cadastro via Google cria uma conta de empreendedor. Para criar três contas locais com senha sem configurar OAuth, execute `docker compose exec api sh` e cole o bloco abaixo no shell do contêiner. Use este exemplo em um banco de testes. Ele imprime as senhas geradas para as contas que acabou de criar. Em uma nova execução, contas com os mesmos e-mails são preservadas.

```sh
node <<'NODE'
const { randomBytes } = require('node:crypto')
const { hash } = require('bcryptjs')
const { Client } = require('pg')

async function main() {
  const env = process.env
  const db = new Client({
    host: env.DATABASE_HOST,
    port: Number(env.DATABASE_PORT),
    database: env.DATABASE_NAME,
    user: env.DATABASE_USER,
    password: env.DATABASE_PASSWORD,
  })
  await db.connect()
  const novas = []
  try {
    await db.query('BEGIN')
    for (const papel of ['GESTOR', 'AVALIADOR', 'EMPREENDEDOR']) {
      const email = papel.toLowerCase() + '@teste.pampatec.example'
      const senha = randomBytes(12).toString('base64url')
      const resultado = await db.query(
        'INSERT INTO usuario (nome, email, tipo_usuario, senha_hash, ativo) VALUES ($1, $2, $3, $4, true) ON CONFLICT (email) DO NOTHING',
        ['Teste ' + papel, email, papel, await hash(senha, 10)],
      )
      if (resultado.rowCount === 1) novas.push({ papel, email, senha })
    }
    await db.query('COMMIT')
    if (novas.length > 0) console.table(novas)
    else console.log('As contas de teste já existem.')
  } catch (erro) {
    await db.query('ROLLBACK')
    throw erro
  } finally {
    await db.end()
  }
}

main().catch(erro => {
  console.error(erro.message)
  process.exitCode = 1
})
NODE
exit
```

No ambiente publicado, solicite à equipe responsável os acessos individuais. A administração dos papéis está descrita no [README do backend](backend/README.md#autenticação-e-papéis).

### 4. Testar o fluxo completo

1. Entre como **gestor**, cadastre um edital ativo com inscrições abertas e confira a rubrica.
2. Entre como **empreendedor**, registre interesse, preencha a proposta, envie os documentos solicitados e submeta.
3. Volte ao **gestor**, abra a notificação, conclua a triagem e designe o avaliador.
4. Entre como **avaliador**, abra a proposta atribuída, dê as notas e envie o parecer.
5. Volte ao **gestor**, consulte a consolidação, registre a decisão e publique o resultado. Confira o aviso e o resultado na conta do **empreendedor**.

## Deploy na AWS

O ambiente da entrega usa uma instância **Amazon EC2 com Ubuntu**, Docker Compose e Nginx. A aplicação e o PostgreSQL rodam em contêineres na mesma instância, e o Nginx publica o frontend e a API no mesmo domínio HTTPS. [Ambiente da entrega](https://pampatec-pep.duckdns.org/login)

### Infraestrutura utilizada na entrega

| Recurso | Configuração |
| --- | --- |
| Serviço | Amazon EC2 |
| Região | Ohio (`us-east-2`) |
| Tipo de instância | `m7i-flex.large` — 2 vCPUs e 8 GiB de RAM |
| Sistema operacional | Ubuntu |
| Armazenamento | EBS gp3 de 30 GiB, criptografado |
| Domínio | `pampatec-pep.duckdns.org` (DuckDNS) |
| HTTPS | Let's Encrypt, com Certbot |

A hospedagem foi disponibilizada para validação e demonstração acadêmica, utilizando o plano gratuito e os créditos da AWS. Sua continuidade depende da disponibilidade da instância, dos créditos e das condições do plano. O sistema funciona independentemente dos computadores dos desenvolvedores.

### 1. Preparar a instância

1. Crie uma instância Ubuntu na EC2 e configure o grupo de segurança com HTTP (80) e HTTPS (443) para o acesso ao portal. Restrinja o SSH (22) aos endereços de administração. Mantenha as portas de frontend, API, banco e Redis fora do grupo público. [Grupos de segurança da EC2](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/ec2-security-groups.html)
2. Instale o Git, o Nginx e o Docker Engine com o plugin do Compose. Aponte o DNS do domínio para o endereço IPv4 público da instância. Na entrega, foi utilizado o DuckDNS. Caso o endereço público mude após uma parada e reinicialização da EC2, atualize o registro DNS. [Instalação do Docker no Ubuntu](https://docs.docker.com/engine/install/ubuntu/)
3. Com acesso autorizado ao GitLab, clone o projeto na instância e selecione a versão da entrega.

```bash
git clone https://gitlab.unipampa.edu.br/ales/rp-vi-2026-2/grupo-3.git
cd grupo-3
git switch dev
# Apenas em uma instalação nova, sem .env existente:
cp -n .env.example .env
chmod 600 .env

# Gerar valores independentes:
openssl rand -hex 24  # POSTGRES_PASSWORD
openssl rand -hex 48  # JWT_SECRET
```

### 2. Configurar e subir o Compose

Use os valores abaixo no `.env` da instância, trocando `portal.exemplo.org` pelo domínio do deploy. Defina também `POSTGRES_PASSWORD` e `JWT_SECRET` próprios da instância, usando os dois valores gerados anteriormente. Em uma instalação existente, preserve o `.env` e as credenciais do banco; não substitua a senha de um banco já inicializado sem um procedimento de alteração de senha.

```dotenv
FRONTEND_URL=https://portal.exemplo.org
FRONTEND_ORIGIN=https://portal.exemplo.org
VITE_API_BASE_URL=https://portal.exemplo.org/api
COOKIE_SECURE=true
TRUST_PROXY=1
FRONTEND_BIND=127.0.0.1
API_BIND=127.0.0.1
GOOGLE_CALLBACK_URL=https://portal.exemplo.org/api/auth/google/callback
```

Para habilitar o Google, adicione as credenciais do cliente OAuth no `.env` e configure um cliente OAuth do tipo aplicativo Web no Google Cloud, com a origem JavaScript autorizada `https://portal.exemplo.org` e a URI de redirecionamento autorizada `https://portal.exemplo.org/api/auth/google/callback`. Para permitir contas de fora da organização, utilize o público externo e, se o aplicativo estiver em modo de teste, cadastre os usuários de teste autorizados. O valor de `TRUST_PROXY=1` corresponde a uma instalação com um único proxy na frente da API. Preserve as origens locais apenas no ambiente de desenvolvimento.

```bash
docker compose config --quiet
docker compose up -d --build --wait
docker compose ps
```

O Compose usa o `.env` da raiz e injeta a URL pública da API no build do frontend. Depois de alterar `VITE_API_BASE_URL`, reconstrua o frontend. [Configuração de variáveis do Compose](https://docs.docker.com/compose/how-tos/environment-variables/variable-interpolation/)

### Compatibilidade do login Google com o prefixo `/api`

No ambiente publicado, o frontend e a API compartilham o mesmo domínio. Durante o deploy, foram necessárias duas correções no código-fonte para preservar o prefixo público `/api` e permitir a validação do estado OAuth.

Confira se a versão selecionada no GitLab já contém essas correções antes de executar o build. Caso ainda não estejam integradas, aplique-as nos arquivos indicados e reconstrua os serviços.

Em `frontend/src/auth.ts`, a função de início do login deve preservar o caminho da URL base da API:

```typescript
export function startGoogleLogin(): void {
  const apiUrl = api.defaults.baseURL ?? window.location.origin
  window.location.assign(apiUrl.replace(/[/]+$/, '') + '/auth/google')
}
```

Em `backend/src/auth/auth.constants.ts`, na função `googleStateCookieOptions()`, utilize o caminho derivado do callback configurado, mantendo as demais opções do cookie:

```typescript
path: new URL(process.env.GOOGLE_CALLBACK_URL || 'http://localhost:3000/auth/google/callback').pathname.replace(/[/]callback$/, ''),
```

Assim, o cookie de estado OAuth utiliza `/api/auth/google` no ambiente publicado e `/auth/google` na configuração local padrão. As propriedades `HttpOnly`, `Secure` (conforme `COOKIE_SECURE`), `SameSite=Lax` e a validação do estado OAuth são preservadas.

Após aplicar as alterações, execute:

```bash
docker compose up -d --build --wait frontend api
```

As correções realizadas diretamente na instância devem ser incorporadas ao repositório para que futuras atualizações não restaurem o comportamento anterior.

### 3. Publicar com Nginx e HTTPS

Na entrega, foi utilizado o arquivo `/etc/nginx/sites-available/default`. Em uma instalação nova, é possível criar um arquivo dedicado em `/etc/nginx/sites-available/pampatec`, como no exemplo abaixo. O Nginx precisa estar na mesma instância que as portas locais do Compose. Substitua `portal.exemplo.org` pelo domínio utilizado.

```nginx
server {
    listen 80;
    server_name portal.exemplo.org;

    client_max_body_size 50M;

    location /api/ {
        proxy_pass http://127.0.0.1:3000/;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $remote_addr;
    }

    location / {
        proxy_pass http://127.0.0.1:4173;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

A barra final do `proxy_pass` da API remove o prefixo público `/api/` antes de encaminhar ao NestJS. O redirecionamento do Google e o caminho do cookie de estado são tratados pelo código da aplicação, conforme a seção anterior. O limite de corpo de 50 MiB corresponde à configuração utilizada no Nginx da entrega e não altera os limites de upload próprios da API. [Documentação do proxy do Nginx](https://nginx.org/en/docs/http/ngx_http_proxy_module.html)

Depois que o domínio resolver para a instância, habilite o site e emita um certificado HTTPS. Em uma instalação nova, com o Certbot e o plugin do Nginx já instalados:

```bash
# Somente se tiver criado o arquivo dedicado pampatec:
sudo ln -s /etc/nginx/sites-available/pampatec /etc/nginx/sites-enabled/pampatec
sudo unlink /etc/nginx/sites-enabled/default  # Se o site padrão estiver habilitado e não for utilizado

sudo nginx -t
sudo systemctl reload nginx
sudo certbot --nginx -d portal.exemplo.org --redirect
curl -fsS https://portal.exemplo.org/api/health
curl -fsS https://portal.exemplo.org/api/health/database
```

Abra `https://portal.exemplo.org/login` e confira o acesso e o fluxo com cada papel. Se habilitou OAuth, teste também o botão **Entrar com Google**. [Instruções de instalação do Certbot](https://certbot.eff.org/instructions)

## Operação e manutenção

No ambiente publicado, execute os comandos abaixo por SSH, na raiz do repositório da instância EC2. O Docker Desktop local e a sessão SSH não precisam permanecer abertos para manter o portal disponível. Parar a instância interrompe o acesso ao sistema; encerrar a instância pode excluir seu armazenamento, conforme a configuração do EBS. O deploy não inclui redundância em outras instâncias.

| Ação | Comando na raiz |
| --- | --- |
| Ver o estado dos contêineres | `docker compose ps` |
| Ver logs da API | `docker compose logs --tail=100 api` |
| Reconstruir e atualizar os serviços | `docker compose up -d --build --wait` |
| Parar a aplicação preservando os volumes | `docker compose down` |
| Listar as migrations conhecidas pela API | `docker compose exec api npm run migration:show` |

A API aplica as migrations pendentes ao iniciar pelo Compose, com `DB_MIGRATIONS_RUN=true` e `synchronize=false`. As migrations ficam em `backend/src/database/migrations/` e são registradas em `backend/src/database/database-options.ts`. Para gerar uma migration fora do contêiner da aplicação, instale as dependências do backend, compile o código e forneça as variáveis de conexão com um banco de desenvolvimento acessível. O caminho do DataSource compilado é `dist/database/data-source.js`. [Geração de migrations no TypeORM](https://typeorm.io/docs/migrations/generating/)

Preserve os volumes do banco e dos anexos. Faça backup dos dois antes de uma atualização que altere o schema. O comando `docker compose down --volumes` remove ambos.

### Diagnóstico rápido

| Sintoma | O que conferir |
| --- | --- |
| A API não inicia | Confirme o `JWT_SECRET`, a senha e o estado do PostgreSQL. Consulte `docker compose logs api postgres`. |
| Login local informa falha de conexão | Confira a origem exata do portal em `FRONTEND_ORIGIN`, inclusive a porta, e se o frontend está usando a URL certa da API. |
| Login em produção falha | Confirme HTTPS, o caminho `/api/` no Nginx e o valor de `VITE_API_BASE_URL` usado no último build. Para Google, confira também o callback e o caminho do cookie. |
| Uma conta entra, mas a tela esperada não aparece | Confira o papel da conta. Para avaliações, confira se a proposta foi atribuída ao avaliador. |

## Testes e contribuições

Rode os testes do frontend a partir da raiz:

```bash
cd frontend
npm ci
npm test
```

Em outro terminal, a partir da raiz, rode os testes e a checagem de tipos do backend:

```bash
cd backend
npm ci
npm run typecheck
npm test
npm run test:e2e
```

A documentação está em [docs/](docs/) e as evidências de execução em [docs/validation/](docs/validation/). Crie branches de contribuição a partir de `dev` e use `dev` como destino do Merge Request.
