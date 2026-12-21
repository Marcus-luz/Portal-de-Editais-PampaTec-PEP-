import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Registra na triagem a verificação de elegibilidade tecnológica (RN01, #12):
 * a proposta só pode ser aprovada na triagem se for de base tecnológica.
 */
export class TriagemElegibilidade1794450000000 implements MigrationInterface {
  name = 'TriagemElegibilidade1794450000000'

  async up(queryRunner: QueryRunner): Promise<void> {
    // Triagens já gravadas não têm a informação: aprovadas contam como
    // elegíveis; nas demais o valor não era registrado e fica falso.
    await queryRunner.query(
      `ALTER TABLE "triagem" ADD "elegivel_base_tecnologica" boolean NOT NULL DEFAULT false`,
    )
    await queryRunner.query(
      `UPDATE "triagem" SET "elegivel_base_tecnologica" = true WHERE "decisao" = 'APROVADA'`,
    )
    await queryRunner.query(`
      ALTER TABLE "triagem"
        ALTER COLUMN "elegivel_base_tecnologica" DROP DEFAULT,
        ADD CONSTRAINT "ck_triagem_elegibilidade"
          CHECK ("decisao" <> 'APROVADA' OR "elegivel_base_tecnologica")
    `)
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "triagem"
        DROP CONSTRAINT "ck_triagem_elegibilidade",
        DROP COLUMN "elegivel_base_tecnologica"
    `)
  }
}
