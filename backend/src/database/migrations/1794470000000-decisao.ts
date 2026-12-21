import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Decisão sobre a proposta (#19): resultado, justificativa, pontuação
 * consolidada, avaliações usadas, autor e data. Uma por proposta.
 */
export class Decisao1794470000000 implements MigrationInterface {
  name = 'Decisao1794470000000'

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "decisao" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "plano_de_negocio_id" uuid NOT NULL,
        "resultado" character varying(20) NOT NULL,
        "justificativa" text,
        "rubrica_id" character varying(40) NOT NULL,
        "medias_por_criterio" jsonb NOT NULL,
        "pontuacao_total" numeric(4,2) NOT NULL,
        "atende_minimos" boolean NOT NULL,
        "avaliacoes_utilizadas" uuid array NOT NULL,
        "decidido_por" uuid NOT NULL,
        "decidido_em" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_decisao" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_decisao_plano" UNIQUE ("plano_de_negocio_id"),
        CONSTRAINT "ck_decisao_resultado" CHECK ("resultado" IN ('SELECIONADA', 'NAO_SELECIONADA')),
        CONSTRAINT "ck_decisao_minimos" CHECK ("resultado" <> 'SELECIONADA' OR "atende_minimos"),
        CONSTRAINT "ck_decisao_justificativa" CHECK (
          "resultado" = 'SELECIONADA' OR ("justificativa" IS NOT NULL AND btrim("justificativa") <> '')
        ),
        CONSTRAINT "ck_decisao_pontuacao" CHECK ("pontuacao_total" BETWEEN 0 AND 5),
        CONSTRAINT "FK_019be6d5f6c2db40287f721f095" FOREIGN KEY ("plano_de_negocio_id")
          REFERENCES "plano_de_negocio"("id") ON DELETE RESTRICT,
        CONSTRAINT "FK_82447d52907744746183c488cd1" FOREIGN KEY ("decidido_por")
          REFERENCES "usuario"("id") ON DELETE RESTRICT
      )
    `)
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "decisao"`)
  }
}
