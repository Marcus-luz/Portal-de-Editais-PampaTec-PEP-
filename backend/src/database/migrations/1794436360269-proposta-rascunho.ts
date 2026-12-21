import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Prepara `plano_de_negocio` para o preenchimento em etapas (#9):
 * - a proposta passa a nascer de uma manifestação (`manifestacao_id`);
 * - o status inicial é RASCUNHO, que aceita resumo e potencial poluidor em
 *   branco; fora do rascunho os dois continuam obrigatórios;
 * - `criado_em` guarda a criação e `submetido_em` só é preenchido no envio;
 * - `respostas` guarda as perguntas do plano de negócio que não têm coluna.
 */
export class PropostaRascunho1794436360269 implements MigrationInterface {
  name = 'PropostaRascunho1794436360269'

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "plano_de_negocio"
        ADD "manifestacao_id" uuid,
        ADD "criado_em" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        ADD "respostas" jsonb NOT NULL DEFAULT '{}'
    `)
    await queryRunner.query(
      `UPDATE "plano_de_negocio" SET "criado_em" = "submetido_em"`,
    )

    // Propostas já existentes são ligadas a uma manifestação livre do mesmo
    // usuário e edital. Se alguma ficar sem par, o SET NOT NULL abaixo falha
    // e a migration é desfeita: o vínculo precisa ser resolvido à mão.
    await queryRunner.query(`
      WITH planos AS (
        SELECT p."id", p."edital_id", e."usuario_id",
               row_number() OVER (
                 PARTITION BY p."edital_id", e."usuario_id" ORDER BY p."submetido_em", p."id"
               ) AS ordem
          FROM "plano_de_negocio" p
          JOIN "empreendedor" e ON e."id" = p."empreendedor_id"
      ),
      manifestacoes AS (
        SELECT m."id", m."edital_id", m."usuario_id",
               row_number() OVER (
                 PARTITION BY m."edital_id", m."usuario_id" ORDER BY m."criado_em", m."id"
               ) AS ordem
          FROM "manifestacao" m
         WHERE m."usuario_id" IS NOT NULL
      )
      UPDATE "plano_de_negocio" p
         SET "manifestacao_id" = m."id"
        FROM planos
        JOIN manifestacoes m
          ON m."edital_id" = planos."edital_id"
         AND m."usuario_id" = planos."usuario_id"
         AND m."ordem" = planos."ordem"
       WHERE p."id" = planos."id"
    `)

    await queryRunner.query(`
      ALTER TABLE "plano_de_negocio"
        ALTER COLUMN "manifestacao_id" SET NOT NULL,
        ALTER COLUMN "resumo_executivo" DROP NOT NULL,
        ALTER COLUMN "potencial_poluidor" DROP NOT NULL,
        ALTER COLUMN "status" SET DEFAULT 'RASCUNHO',
        ALTER COLUMN "submetido_em" DROP NOT NULL,
        ALTER COLUMN "submetido_em" DROP DEFAULT
    `)
    await queryRunner.query(`
      ALTER TABLE "plano_de_negocio"
        ADD CONSTRAINT "uq_plano_manifestacao" UNIQUE ("manifestacao_id"),
        ADD CONSTRAINT "FK_plano_manifestacao"
          FOREIGN KEY ("manifestacao_id") REFERENCES "manifestacao"("id") ON DELETE RESTRICT,
        ADD CONSTRAINT "ck_plano_campos_da_submissao" CHECK (
          "status" = 'RASCUNHO'
          OR ("resumo_executivo" IS NOT NULL AND "potencial_poluidor" IS NOT NULL)
        )
    `)
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    // Rascunhos não existem no modelo anterior; se houver algum, o SET NOT
    // NULL abaixo falha e a reversão é desfeita.
    await queryRunner.query(`
      ALTER TABLE "plano_de_negocio"
        DROP CONSTRAINT "ck_plano_campos_da_submissao",
        DROP CONSTRAINT "FK_plano_manifestacao",
        DROP CONSTRAINT "uq_plano_manifestacao"
    `)
    await queryRunner.query(`
      ALTER TABLE "plano_de_negocio"
        ALTER COLUMN "submetido_em" SET DEFAULT now(),
        ALTER COLUMN "submetido_em" SET NOT NULL,
        ALTER COLUMN "status" SET DEFAULT 'SUBMETIDO',
        ALTER COLUMN "potencial_poluidor" SET NOT NULL,
        ALTER COLUMN "resumo_executivo" SET NOT NULL
    `)
    await queryRunner.query(`
      ALTER TABLE "plano_de_negocio"
        DROP COLUMN "respostas",
        DROP COLUMN "criado_em",
        DROP COLUMN "manifestacao_id"
    `)
  }
}
