# Evidências de validação — especificação 001

## Executado localmente em 2026-11-02

| Verificação | Comando | Resultado |
| --- | --- | --- |
| Dependências e build do frontend | `cd frontend; npm ci; npm run build` | Concluído com sucesso. |
| Dependências e build da API | `cd backend; npm ci; npm run build` | Concluído com sucesso. |
| Sintaxe e interpolação do Compose | `docker compose config --quiet` com `.env` local de validação | Concluído com sucesso. |
| Imagens de dados | Consulta ao manifest do Docker Registry para `postgres:18.6-trixie` e `redis:8.10.2-alpine3.23` | Ambas retornaram HTTP 200. |

O adaptador Express do NestJS foi atualizado de 12.2.0 para 12.3.2 antes da validação, eliminando a vulnerabilidade alta transitiva de `multer` identificada pelo `npm audit`.

O daemon Docker Desktop não estava disponível nesta máquina durante a implementação; por isso, a execução dos quatro contêineres, a chamada HTTP no host e a prova de persistência devem ser feitas conforme a seção seguinte quando o daemon estiver ativo.

## Verificação do ambiente Docker

Após iniciar o ambiente, execute os comandos abaixo e registre o resultado na solicitação de mesclagem:

```powershell
docker compose ps
Invoke-RestMethod http://localhost:3000/health
Invoke-RestMethod http://localhost:3000/health/database
docker compose exec redis redis-cli ping
docker compose port postgres 5432
docker compose port redis 6379
```

Resultados esperados: os dois endpoints retornam `{ "status": "ok" }`, Redis retorna `PONG`, e os dois últimos comandos não retornam uma porta publicada. Abra `http://localhost:4173` e confirme o texto “API disponível.”.

Para a prova de persistência, sem eliminar o volume:

```powershell
docker compose exec postgres psql -U pampatec_app -d pampatec -c "CREATE TABLE infrastructure_validation (value text); INSERT INTO infrastructure_validation VALUES ('persisted');"
docker compose up -d --force-recreate postgres
docker compose exec postgres psql -U pampatec_app -d pampatec -c "SELECT * FROM infrastructure_validation;"
docker compose exec postgres psql -U pampatec_app -d pampatec -c "DROP TABLE infrastructure_validation;"
```

O registro `persisted` deve continuar disponível após a recriação. A tabela existe apenas como dado técnico temporário e deve ser removida ao fim da verificação.
