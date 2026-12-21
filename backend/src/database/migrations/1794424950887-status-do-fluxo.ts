import { MigrationInterface, QueryRunner } from 'typeorm'

/** Status do modelo inicial, antes desta migration. */
const STATUS_ANTIGOS = [
  'SUBMETIDA',
  'EM_MENTORIA',
  'EM_AVALIACAO',
  'AGENDADA_BANCA',
  'APROVADA',
  'REPROVADA',
]
// O histórico começa na submissão: não aceita RASCUNHO.
const STATUS_HISTORICO = [
  'SUBMETIDO',
  'EM_TRIAGEM',
  'PENDENTE_CORRECAO',
  'EM_AVALIACAO',
  'REPROVADO_TRIAGEM',
  'DECISAO_REGISTRADA',
  'RESULTADO_PUBLICADO',
]
const STATUS_PLANO = ['RASCUNHO', ...STATUS_HISTORICO]

/**
 * De cada status antigo para o estado equivalente do MVP. Mentoria e banca
 * agendada não fazem parte do MVP e ficam em avaliação. O modelo antigo não
 * guardava a decisão separada do status: APROVADA e REPROVADA viram
 * DECISAO_REGISTRADA, e a decisão em si precisa ser registrada de novo.
 */
const DE_PARA: Record<string, string> = {
  SUBMETIDA: 'SUBMETIDO',
  EM_MENTORIA: 'EM_AVALIACAO',
  AGENDADA_BANCA: 'EM_AVALIACAO',
  APROVADA: 'DECISAO_REGISTRADA',
  REPROVADA: 'DECISAO_REGISTRADA',
}

const lista = (valores: string[]) => valores.map((v) => `'${v}'`).join(', ')

/**
 * Estados do fluxo do MVP (RF07), conforme a página "Definições Gerais do
 * MVP": RASCUNHO, SUBMETIDO, EM_TRIAGEM, PENDENTE_CORRECAO, EM_AVALIACAO,
 * REPROVADO_TRIAGEM, DECISAO_REGISTRADA e RESULTADO_PUBLICADO.
 * Também torna historico_status imutável no banco (RNF-RAS-03).
 */
export class StatusDoFluxo1794424950887 implements MigrationInterface {
  name = 'StatusDoFluxo1794424950887'

  async up(queryRunner: QueryRunner): Promise<void> {
    await this.removerChecks(queryRunner)
    for (const [antigo, novo] of Object.entries(DE_PARA)) {
      await this.trocar(queryRunner, antigo, novo)
    }
    await this.criarChecks(queryRunner, STATUS_PLANO, STATUS_HISTORICO)
    await queryRunner.query(
      `ALTER TABLE "plano_de_negocio" ALTER COLUMN "status" SET DEFAULT 'SUBMETIDO'`,
    )

    await queryRunner.query(`
      CREATE FUNCTION "historico_status_imutavel"() RETURNS trigger AS $$
      BEGIN
        RAISE EXCEPTION 'historico_status é append-only: % não é permitido', TG_OP;
      END;
      $$ LANGUAGE plpgsql
    `)
    await queryRunner.query(`
      CREATE TRIGGER "tg_historico_status_imutavel"
      BEFORE UPDATE OR DELETE ON "historico_status"
      FOR EACH ROW EXECUTE FUNCTION "historico_status_imutavel"()
    `)
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP TRIGGER "tg_historico_status_imutavel" ON "historico_status"`,
    )
    await queryRunner.query(`DROP FUNCTION "historico_status_imutavel"()`)

    await this.removerChecks(queryRunner)
    await this.trocar(queryRunner, 'SUBMETIDO', 'SUBMETIDA')
    await queryRunner.query(
      `ALTER TABLE "plano_de_negocio" ALTER COLUMN "status" SET DEFAULT 'SUBMETIDA'`,
    )
    // Falha se houver registros nos estados que só existem no modelo novo,
    // para não perder dados.
    await this.criarChecks(queryRunner, STATUS_ANTIGOS, STATUS_ANTIGOS)
  }

  private async trocar(queryRunner: QueryRunner, de: string, para: string): Promise<void> {
    await queryRunner.query(
      `UPDATE "plano_de_negocio" SET "status" = $1 WHERE "status" = $2`,
      [para, de],
    )
    await queryRunner.query(
      `UPDATE "historico_status" SET "status_novo" = $1 WHERE "status_novo" = $2`,
      [para, de],
    )
    await queryRunner.query(
      `UPDATE "historico_status" SET "status_anterior" = $1 WHERE "status_anterior" = $2`,
      [para, de],
    )
  }

  private async removerChecks(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "plano_de_negocio" DROP CONSTRAINT "ck_plano_status"`,
    )
    await queryRunner.query(`
      ALTER TABLE "historico_status"
        DROP CONSTRAINT "ck_historico_status_novo",
        DROP CONSTRAINT "ck_historico_status_anterior"
    `)
  }

  private async criarChecks(
    queryRunner: QueryRunner,
    statusPlano: string[],
    statusHistorico: string[],
  ): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "plano_de_negocio"
        ADD CONSTRAINT "ck_plano_status"
          CHECK ("status" IN (${lista(statusPlano)}))
    `)
    await queryRunner.query(`
      ALTER TABLE "historico_status"
        ADD CONSTRAINT "ck_historico_status_novo"
          CHECK ("status_novo" IN (${lista(statusHistorico)})),
        ADD CONSTRAINT "ck_historico_status_anterior"
          CHECK ("status_anterior" IS NULL
                 OR "status_anterior" IN (${lista(statusHistorico)}))
    `)
  }
}
