import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Liga a manifestação ao usuário que a registrou. A coluna aceita nulo
 * porque registros anteriores à exigência de login não têm dono.
 */
export class ManifestacaoDoUsuario1794428416463 implements MigrationInterface {
  name = 'ManifestacaoDoUsuario1794428416463'

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "manifestacao" ADD "usuario_id" uuid`)
    await queryRunner.query(`
      ALTER TABLE "manifestacao"
        ADD CONSTRAINT "FK_manifestacao_usuario"
        FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE RESTRICT
    `)
    await queryRunner.query(
      `CREATE INDEX "ix_manifestacao_usuario" ON "manifestacao" ("usuario_id")`,
    )
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "ix_manifestacao_usuario"`)
    await queryRunner.query(
      `ALTER TABLE "manifestacao" DROP CONSTRAINT "FK_manifestacao_usuario"`,
    )
    await queryRunner.query(`ALTER TABLE "manifestacao" DROP COLUMN "usuario_id"`)
  }
}
