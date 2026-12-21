import { MigrationInterface, QueryRunner } from 'typeorm'

export class RubricaPorEdital1794510000000 implements MigrationInterface {
  name = 'RubricaPorEdital1794510000000'

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "edital" ADD "rubrica" jsonb`)
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "edital" DROP COLUMN "rubrica"`)
  }
}
