import type { DataSourceOptions } from 'typeorm'
import { entities } from './entities'
import { ModeloInicial1793754126485 } from './migrations/1793754126485-ModeloInicial'
import { ManifestacaoInicial } from './migrations/1794021500501-ManifestacaoInicial'
import { CreateUsers1794131200000 } from './migrations/1794131200000-create-users'
import { AddGoogleAuthToUsers1794134800000 } from './migrations/1794134800000-add-google-auth-to-users'
import { MigrarUsersParaUsuario1794424643608 } from './migrations/1794424643608-migrar-users-para-usuario'
import { StatusDoFluxo1794424950887 } from './migrations/1794424950887-status-do-fluxo'
import { ManifestacaoDoUsuario1794428416463 } from './migrations/1794428416463-manifestacao-do-usuario'
import { PropostaRascunho1794436360269 } from './migrations/1794436360269-proposta-rascunho'
import { TriagemElegibilidade1794450000000 } from './migrations/1794450000000-triagem-elegibilidade'
import { AvaliacaoRubrica1794460000000 } from './migrations/1794460000000-avaliacao-rubrica'
import { Decisao1794470000000 } from './migrations/1794470000000-decisao'
import { RubricaConfiguravel1794500000000 } from './migrations/1794500000000-rubrica-configuravel'
import { RubricaPorEdital1794510000000 } from './migrations/1794510000000-rubrica-por-edital'
import { AvaliacaoRubricaVariavel1794520000000 } from './migrations/1794520000000-avaliacao-rubrica-variavel'
import { LeituraDeNotificacoes1794530000000 } from './migrations/1794530000000-leitura-de-notificacoes'

export function databaseOptions(): DataSourceOptions {
  return {
    type: 'postgres',
    host: process.env.DATABASE_HOST ?? 'postgres',
    port: Number(process.env.DATABASE_PORT ?? 5432),
    username: process.env.DATABASE_USER,
    password: process.env.DATABASE_PASSWORD,
    database: process.env.DATABASE_NAME,
    synchronize: false,
    migrationsRun: process.env.DB_MIGRATIONS_RUN === 'true',
    entities,
    migrations: [
      ModeloInicial1793754126485,
      ManifestacaoInicial,
      CreateUsers1794131200000,
      AddGoogleAuthToUsers1794134800000,
      MigrarUsersParaUsuario1794424643608,
      StatusDoFluxo1794424950887,
      ManifestacaoDoUsuario1794428416463,
      PropostaRascunho1794436360269,
      TriagemElegibilidade1794450000000,
      AvaliacaoRubrica1794460000000,
      Decisao1794470000000,
      RubricaConfiguravel1794500000000,
      RubricaPorEdital1794510000000,
      AvaliacaoRubricaVariavel1794520000000,
      LeituraDeNotificacoes1794530000000,
    ],
  }
}
