import { MigrationInterface, QueryRunner } from 'typeorm'

export class RubricaConfiguravel1794500000000 implements MigrationInterface {
  name = 'RubricaConfiguravel1794500000000'

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "rubrica_configurada" (
        "id" varchar(40) NOT NULL,
        "nome" varchar(255) NOT NULL,
        "pontuacao_maxima" smallint NOT NULL DEFAULT 5,
        "criterios" jsonb NOT NULL,
        "atualizado_em" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "pk_rubrica_configurada" PRIMARY KEY ("id")
      )
    `)
    await queryRunner.query(`
      ALTER TABLE "avaliacao"
      ADD "rubrica_snapshot" jsonb,
      ADD "notas_json" jsonb
    `)
    await queryRunner.query(`
      INSERT INTO "rubrica_configurada" ("id", "nome", "pontuacao_maxima", "criterios")
      VALUES (
        'pampatec-mvp-v1',
        'Rubrica de avaliação do MVP',
        5,
        '[{"id":"inovacao","nome":"Inovação e Diferencial","descricao":"Avalia o grau de inovação e o diferencial da solução proposta.","peso":0.2,"notaMinima":0,"notaMaxima":5},{"id":"modeloNegocio","nome":"Modelo de Negócio","descricao":"Avalia a clareza e a sustentabilidade do modelo de receita.","peso":0.2,"notaMinima":0,"notaMaxima":5},{"id":"equipe","nome":"Equipe","descricao":"Avalia as competências e a complementaridade da equipe.","peso":0.2,"notaMinima":0,"notaMaxima":5},{"id":"impacto","nome":"Impacto e Sustentabilidade","descricao":"Avalia o impacto socioambiental e a contribuição para o desenvolvimento.","peso":0.2,"notaMinima":0,"notaMaxima":5},{"id":"viabilidade","nome":"Viabilidade de Mercado","descricao":"Avalia o entendimento do mercado, dos clientes e dos concorrentes.","peso":0.2,"notaMinima":0,"notaMaxima":5}]'::jsonb
      )
      ON CONFLICT ("id") DO NOTHING
    `)
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "avaliacao" DROP COLUMN "notas_json", DROP COLUMN "rubrica_snapshot"`)
    await queryRunner.query(`DROP TABLE "rubrica_configurada"`)
  }
}
