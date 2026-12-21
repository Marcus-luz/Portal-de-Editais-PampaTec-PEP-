import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Unifica o login na tabela `usuario`. Os registros de `users` são copiados
 * como EMPREENDEDOR, mantendo o id, e a tabela `users` é removida.
 * Quem já existir em `usuario` com o mesmo e-mail ou conta Google é mantido.
 */
export class MigrarUsersParaUsuario1794424643608 implements MigrationInterface {
  name = 'MigrarUsersParaUsuario1794424643608'

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      INSERT INTO "usuario"
        ("id", "nome", "email", "senha_hash", "google_sub", "tipo_usuario",
         "ativo", "criado_em", "atualizado_em")
      SELECT
        u."id", u."name", lower(u."email"), u."password_hash", u."google_id",
        'EMPREENDEDOR', u."is_active", u."created_at", u."updated_at"
      FROM "users" u
      WHERE NOT EXISTS (
        SELECT 1 FROM "usuario" e
        WHERE e."email" = lower(u."email")
           OR e."id" = u."id"
           OR (u."google_id" IS NOT NULL AND e."google_sub" = u."google_id")
      )
    `)
    await queryRunner.query(`DROP TABLE "users"`)
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "users" (
        "id" uuid NOT NULL,
        "email" character varying(255) NOT NULL,
        "name" character varying(120) NOT NULL,
        "password_hash" character varying(255) NOT NULL,
        "is_active" boolean NOT NULL DEFAULT true,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "google_id" character varying(255),
        "picture_url" character varying(500),
        CONSTRAINT "PK_users" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_users_email" UNIQUE ("email"),
        CONSTRAINT "UQ_users_google_id" UNIQUE ("google_id")
      )
    `)
    // Só voltam as contas com senha: `users.password_hash` é obrigatório.
    await queryRunner.query(`
      INSERT INTO "users"
        ("id", "email", "name", "password_hash", "is_active",
         "created_at", "updated_at", "google_id")
      SELECT
        "id", "email", left("nome", 120), "senha_hash", "ativo",
        "criado_em", "atualizado_em", "google_sub"
      FROM "usuario"
      WHERE "senha_hash" IS NOT NULL
    `)
  }
}
