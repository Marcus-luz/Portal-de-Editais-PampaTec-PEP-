import { MigrationInterface, QueryRunner } from "typeorm";

export class ManifestacaoInicial implements MigrationInterface {
  name = "ManifestacaoInicial1794021500501";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "manifestacao" (
        "id"                 uuid          NOT NULL DEFAULT gen_random_uuid(),
        "nome_empreendedor"  varchar(200)  NOT NULL,
        "titulo_proposta"    varchar(255)  NOT NULL,
        "base_tecnologica"   text          NOT NULL,
        "edital_id"          uuid          NOT NULL,
        "status"             varchar(30)   NOT NULL DEFAULT 'MANIFESTACAO_REGISTRADA',
        "criado_em"          TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "ck_manifestacao_status" CHECK ("status" IN ('MANIFESTACAO_REGISTRADA')),
        CONSTRAINT "PK_manifestacao" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(`
      ALTER TABLE "manifestacao"
        ADD CONSTRAINT "FK_manifestacao_edital"
        FOREIGN KEY ("edital_id") REFERENCES "edital"("id") ON DELETE RESTRICT
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "manifestacao" DROP CONSTRAINT "FK_manifestacao_edital"`);
    await queryRunner.query(`DROP TABLE "manifestacao"`);
  }
}
