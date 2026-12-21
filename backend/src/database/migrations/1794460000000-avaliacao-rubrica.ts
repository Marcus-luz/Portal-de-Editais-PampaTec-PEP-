import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Avaliação com a rubrica do MVP (#16): cinco critérios com nota inteira de
 * 0 a 5 e pontuação total de 0 a 5, no lugar de três notas de 0 a 10.
 */
export class AvaliacaoRubrica1794460000000 implements MigrationInterface {
  name = 'AvaliacaoRubrica1794460000000'

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "avaliacao"
        DROP CONSTRAINT "ck_avaliacao_envio_final",
        DROP CONSTRAINT "ck_avaliacao_nota_total",
        DROP CONSTRAINT "ck_avaliacao_nota_equipe",
        DROP CONSTRAINT "ck_avaliacao_nota_mercado",
        DROP CONSTRAINT "ck_avaliacao_nota_inovacao"
    `)
    await queryRunner.query(`ALTER TABLE "avaliacao" RENAME COLUMN "nota_mercado" TO "nota_viabilidade"`)
    // Notas antigas (0 a 10) passam para a escala de 0 a 5.
    await queryRunner.query(`
      ALTER TABLE "avaliacao"
        ALTER COLUMN "nota_inovacao" TYPE smallint USING round("nota_inovacao" / 2),
        ALTER COLUMN "nota_viabilidade" TYPE smallint USING round("nota_viabilidade" / 2),
        ALTER COLUMN "nota_equipe" TYPE smallint USING round("nota_equipe" / 2),
        ALTER COLUMN "nota_total" TYPE numeric(4,2),
        ADD "nota_modelo_negocio" smallint,
        ADD "nota_impacto" smallint,
        ADD "rubrica_id" character varying(40) NOT NULL DEFAULT 'pampatec-mvp-v1'
    `)
    // Avaliações já finalizadas não tinham os dois critérios novos: recebem a
    // média arredondada dos três antigos, e o total é recalculado.
    await queryRunner.query(`
      UPDATE "avaliacao"
         SET "nota_modelo_negocio" = round(("nota_inovacao" + "nota_viabilidade" + "nota_equipe") / 3.0),
             "nota_impacto" = round(("nota_inovacao" + "nota_viabilidade" + "nota_equipe") / 3.0)
       WHERE NOT "status_rascunho"
    `)
    await queryRunner.query(`
      UPDATE "avaliacao"
         SET "nota_total" = CASE
               WHEN "nota_inovacao" IS NULL OR "nota_modelo_negocio" IS NULL OR "nota_equipe" IS NULL
                 OR "nota_impacto" IS NULL OR "nota_viabilidade" IS NULL THEN NULL
               ELSE round(("nota_inovacao" + "nota_modelo_negocio" + "nota_equipe" + "nota_impacto" + "nota_viabilidade") * 0.2, 2)
             END
    `)
    await queryRunner.query(`
      ALTER TABLE "avaliacao"
        ALTER COLUMN "rubrica_id" DROP DEFAULT,
        ADD CONSTRAINT "ck_avaliacao_nota_inovacao" CHECK ("nota_inovacao" BETWEEN 0 AND 5),
        ADD CONSTRAINT "ck_avaliacao_nota_modelo_negocio" CHECK ("nota_modelo_negocio" BETWEEN 0 AND 5),
        ADD CONSTRAINT "ck_avaliacao_nota_equipe" CHECK ("nota_equipe" BETWEEN 0 AND 5),
        ADD CONSTRAINT "ck_avaliacao_nota_impacto" CHECK ("nota_impacto" BETWEEN 0 AND 5),
        ADD CONSTRAINT "ck_avaliacao_nota_viabilidade" CHECK ("nota_viabilidade" BETWEEN 0 AND 5),
        ADD CONSTRAINT "ck_avaliacao_nota_total" CHECK ("nota_total" BETWEEN 0 AND 5),
        ADD CONSTRAINT "ck_avaliacao_envio_final" CHECK (
          "status_rascunho" OR (
            "parecer_descritivo" IS NOT NULL AND btrim("parecer_descritivo") <> ''
            AND "nota_inovacao" IS NOT NULL AND "nota_modelo_negocio" IS NOT NULL
            AND "nota_equipe" IS NOT NULL AND "nota_impacto" IS NOT NULL
            AND "nota_viabilidade" IS NOT NULL AND "nota_total" IS NOT NULL
            AND "avaliado_em" IS NOT NULL
          )
        )
    `)
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "avaliacao"
        DROP CONSTRAINT "ck_avaliacao_envio_final",
        DROP CONSTRAINT "ck_avaliacao_nota_total",
        DROP CONSTRAINT "ck_avaliacao_nota_viabilidade",
        DROP CONSTRAINT "ck_avaliacao_nota_impacto",
        DROP CONSTRAINT "ck_avaliacao_nota_equipe",
        DROP CONSTRAINT "ck_avaliacao_nota_modelo_negocio",
        DROP CONSTRAINT "ck_avaliacao_nota_inovacao"
    `)
    // Volta para três notas de 0 a 10; os dois critérios novos se perdem.
    await queryRunner.query(`
      ALTER TABLE "avaliacao"
        DROP COLUMN "rubrica_id",
        DROP COLUMN "nota_impacto",
        DROP COLUMN "nota_modelo_negocio",
        ALTER COLUMN "nota_inovacao" TYPE numeric(4,2) USING "nota_inovacao" * 2,
        ALTER COLUMN "nota_viabilidade" TYPE numeric(4,2) USING "nota_viabilidade" * 2,
        ALTER COLUMN "nota_equipe" TYPE numeric(4,2) USING "nota_equipe" * 2,
        ALTER COLUMN "nota_total" TYPE numeric(5,2)
    `)
    await queryRunner.query(`ALTER TABLE "avaliacao" RENAME COLUMN "nota_viabilidade" TO "nota_mercado"`)
    await queryRunner.query(`
      UPDATE "avaliacao" SET "nota_total" = "nota_inovacao" + "nota_mercado" + "nota_equipe"
       WHERE "nota_inovacao" IS NOT NULL AND "nota_mercado" IS NOT NULL AND "nota_equipe" IS NOT NULL
    `)
    await queryRunner.query(`
      ALTER TABLE "avaliacao"
        ADD CONSTRAINT "ck_avaliacao_nota_inovacao" CHECK ("nota_inovacao" BETWEEN 0 AND 10),
        ADD CONSTRAINT "ck_avaliacao_nota_mercado" CHECK ("nota_mercado" BETWEEN 0 AND 10),
        ADD CONSTRAINT "ck_avaliacao_nota_equipe" CHECK ("nota_equipe" BETWEEN 0 AND 10),
        ADD CONSTRAINT "ck_avaliacao_nota_total" CHECK ("nota_total" BETWEEN 0 AND 30),
        ADD CONSTRAINT "ck_avaliacao_envio_final" CHECK (
          "status_rascunho" OR (
            "parecer_descritivo" IS NOT NULL AND btrim("parecer_descritivo") <> ''
            AND "nota_inovacao" IS NOT NULL AND "nota_mercado" IS NOT NULL
            AND "nota_equipe" IS NOT NULL AND "nota_total" IS NOT NULL
            AND "avaliado_em" IS NOT NULL
          )
        )
    `)
  }
}
