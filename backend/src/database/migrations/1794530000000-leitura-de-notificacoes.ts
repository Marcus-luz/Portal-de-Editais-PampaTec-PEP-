import type { MigrationInterface, QueryRunner } from 'typeorm'

export class LeituraDeNotificacoes1794530000000 implements MigrationInterface {
  name = 'LeituraDeNotificacoes1794530000000'

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE notificacao_leitura (
        usuario_id uuid NOT NULL REFERENCES usuario (id) ON DELETE CASCADE,
        notificacao_id varchar(120) NOT NULL,
        lida_em timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (usuario_id, notificacao_id)
      )
    `)
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE notificacao_leitura')
  }
}
