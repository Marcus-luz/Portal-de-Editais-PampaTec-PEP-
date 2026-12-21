import type { MigrationInterface, QueryRunner } from 'typeorm'

const CAMPOS_FINAIS = `
  "parecer_descritivo" IS NOT NULL AND btrim("parecer_descritivo") <> ''
  AND "nota_total" IS NOT NULL AND "avaliado_em" IS NOT NULL
`

const NOTAS_LEGADAS = `
  "nota_inovacao" IS NOT NULL AND "nota_modelo_negocio" IS NOT NULL
  AND "nota_equipe" IS NOT NULL AND "nota_impacto" IS NOT NULL
  AND "nota_viabilidade" IS NOT NULL
`

export class AvaliacaoRubricaVariavel1794520000000 implements MigrationInterface {
  name = 'AvaliacaoRubricaVariavel1794520000000'

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "avaliacao"
        DROP CONSTRAINT "ck_avaliacao_envio_final",
        DROP CONSTRAINT "ck_avaliacao_nota_total",
        ALTER COLUMN "nota_total" TYPE numeric(5,2),
        ADD CONSTRAINT "ck_avaliacao_nota_total" CHECK ("nota_total" BETWEEN 0 AND 100),
        ADD CONSTRAINT "ck_avaliacao_envio_final" CHECK (
          "status_rascunho" OR (
            ${CAMPOS_FINAIS} AND CASE
              WHEN "rubrica_snapshot" IS NULL AND "notas_json" IS NULL THEN ${NOTAS_LEGADAS}
              ELSE "rubrica_snapshot" IS NOT NULL AND jsonb_typeof("rubrica_snapshot") = 'object'
                AND "notas_json" IS NOT NULL AND jsonb_typeof("notas_json") = 'object'
                AND "notas_json" <> '{}'::jsonb
            END
          )
        )
    `)
    await queryRunner.query(`
      ALTER TABLE "decisao"
        DROP CONSTRAINT "ck_decisao_pontuacao",
        ALTER COLUMN "pontuacao_total" TYPE numeric(5,2),
        ADD CONSTRAINT "ck_decisao_pontuacao" CHECK ("pontuacao_total" BETWEEN 0 AND 100)
    `)
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "decisao"
        DROP CONSTRAINT "ck_decisao_pontuacao",
        ALTER COLUMN "pontuacao_total" TYPE numeric(4,2),
        ADD CONSTRAINT "ck_decisao_pontuacao" CHECK ("pontuacao_total" BETWEEN 0 AND 5)
    `)
    await queryRunner.query(`
      ALTER TABLE "avaliacao"
        DROP CONSTRAINT "ck_avaliacao_envio_final",
        DROP CONSTRAINT "ck_avaliacao_nota_total",
        ALTER COLUMN "nota_total" TYPE numeric(4,2),
        ADD CONSTRAINT "ck_avaliacao_nota_total" CHECK ("nota_total" BETWEEN 0 AND 5),
        ADD CONSTRAINT "ck_avaliacao_envio_final" CHECK (
          "status_rascunho" OR (${CAMPOS_FINAIS} AND ${NOTAS_LEGADAS})
        )
    `)
  }
}
