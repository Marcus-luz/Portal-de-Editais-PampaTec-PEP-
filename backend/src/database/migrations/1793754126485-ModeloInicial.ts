import { MigrationInterface, QueryRunner } from "typeorm";

export class ModeloInicial1793754126485 implements MigrationInterface {
    name = 'ModeloInicial1793754126485'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE "usuario" (
                "id" uuid NOT NULL DEFAULT gen_random_uuid(),
                "nome" character varying(200) NOT NULL,
                "email" character varying(254) NOT NULL,
                "senha_hash" character varying(255),
                "google_sub" character varying(255),
                "tipo_usuario" character varying(30) NOT NULL,
                "ativo" boolean NOT NULL DEFAULT true,
                "criado_em" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "atualizado_em" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "UQ_2863682842e688ca198eb25c124" UNIQUE ("email"),
                CONSTRAINT "UQ_b89a30f1f9a137fc567bf0de242" UNIQUE ("google_sub"),
                CONSTRAINT "ck_usuario_tipo" CHECK (
                    "tipo_usuario" IN ('GESTOR', 'AVALIADOR', 'EMPREENDEDOR')
                ),
                CONSTRAINT "PK_a56c58e5cabaa04fb2c98d2d7e2" PRIMARY KEY ("id")
            )
        `);
        await queryRunner.query(`
            CREATE TABLE "avaliador" (
                "id" uuid NOT NULL DEFAULT gen_random_uuid(),
                "usuario_id" uuid NOT NULL,
                "instituicao" character varying(150),
                "area_expertise" character varying(150),
                "biografia" text,
                "criado_em" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "REL_e8cbd26de2a2cfb92e725c1c55" UNIQUE ("usuario_id"),
                CONSTRAINT "PK_54f398c3b24bde90ffe41702709" PRIMARY KEY ("id")
            )
        `);
        await queryRunner.query(`
            CREATE TABLE "edital" (
                "id" uuid NOT NULL DEFAULT gen_random_uuid(),
                "numero_edital" character varying(30) NOT NULL,
                "ano" integer NOT NULL,
                "titulo" character varying(255) NOT NULL,
                "tipo_edital" character varying(30) NOT NULL,
                "descricao" text,
                "data_abertura" TIMESTAMP WITH TIME ZONE,
                "data_encerramento" TIMESTAMP WITH TIME ZONE,
                "ativo" boolean NOT NULL DEFAULT true,
                "criado_em" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "ck_edital_tipo" CHECK ("tipo_edital" IN ('INCUBACAO', 'ASSOCIADA')),
                CONSTRAINT "PK_521e2170c236167de6dc1e176f1" PRIMARY KEY ("id")
            )
        `);
        await queryRunner.query(`
            CREATE TABLE "empreendedor" (
                "id" uuid NOT NULL DEFAULT gen_random_uuid(),
                "usuario_id" uuid NOT NULL,
                "cpf_cnpj" character varying(18) NOT NULL,
                "razao_social" character varying(200),
                "telefone" character varying(20),
                "data_limite_cnpj" TIMESTAMP WITH TIME ZONE,
                "criado_em" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "UQ_44f6604db017ae0119e8dfb4759" UNIQUE ("cpf_cnpj"),
                CONSTRAINT "REL_4fd4278d929a9496da0fbefb17" UNIQUE ("usuario_id"),
                CONSTRAINT "PK_442eafdb955dc96a7993d6365b4" PRIMARY KEY ("id")
            )
        `);
        await queryRunner.query(`
            CREATE TABLE "plano_de_negocio" (
                "id" uuid NOT NULL DEFAULT gen_random_uuid(),
                "edital_id" uuid NOT NULL,
                "empreendedor_id" uuid NOT NULL,
                "titulo" character varying(255) NOT NULL,
                "resumo_executivo" text NOT NULL,
                "potencial_poluidor" character varying(20) NOT NULL,
                "status" character varying(30) NOT NULL DEFAULT 'SUBMETIDA',
                "submetido_em" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "atualizado_em" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "ck_plano_status" CHECK (
                    "status" IN (
                        'SUBMETIDA',
                        'EM_MENTORIA',
                        'EM_AVALIACAO',
                        'AGENDADA_BANCA',
                        'APROVADA',
                        'REPROVADA'
                    )
                ),
                CONSTRAINT "ck_plano_potencial_poluidor" CHECK (
                    "potencial_poluidor" IN ('BAIXO', 'MEDIO', 'ALTO')
                ),
                CONSTRAINT "PK_d2f5042e2b702ac8d6482d9a94c" PRIMARY KEY ("id")
            )
        `);
        await queryRunner.query(`
            CREATE INDEX "ix_plano_status" ON "plano_de_negocio" ("status")
        `);
        await queryRunner.query(`
            CREATE TABLE "designacao_avaliador" (
                "id" uuid NOT NULL DEFAULT gen_random_uuid(),
                "plano_de_negocio_id" uuid NOT NULL,
                "avaliador_id" uuid NOT NULL,
                "designado_por" uuid NOT NULL,
                "designado_em" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "revogado_em" TIMESTAMP WITH TIME ZONE,
                CONSTRAINT "uq_designacao_plano_avaliador" UNIQUE ("plano_de_negocio_id", "avaliador_id"),
                CONSTRAINT "PK_1aac6efc53e39bdd723d42d6d5e" PRIMARY KEY ("id")
            )
        `);
        await queryRunner.query(`
            CREATE TABLE "avaliacao" (
                "id" uuid NOT NULL DEFAULT gen_random_uuid(),
                "plano_de_negocio_id" uuid NOT NULL,
                "avaliador_id" uuid NOT NULL,
                "nota_inovacao" numeric(4, 2),
                "nota_mercado" numeric(4, 2),
                "nota_equipe" numeric(4, 2),
                "nota_total" numeric(5, 2),
                "parecer_descritivo" text,
                "status_rascunho" boolean NOT NULL DEFAULT true,
                "atualizado_em" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "avaliado_em" TIMESTAMP WITH TIME ZONE,
                CONSTRAINT "uq_avaliacao_plano_avaliador" UNIQUE ("plano_de_negocio_id", "avaliador_id"),
                CONSTRAINT "ck_avaliacao_envio_final" CHECK (
                    "status_rascunho"
                    OR (
                        "parecer_descritivo" IS NOT NULL
                        AND btrim("parecer_descritivo") <> ''
                        AND "nota_inovacao" IS NOT NULL
                        AND "nota_mercado" IS NOT NULL
                        AND "nota_equipe" IS NOT NULL
                        AND "nota_total" IS NOT NULL
                        AND "avaliado_em" IS NOT NULL
                    )
                ),
                CONSTRAINT "ck_avaliacao_nota_total" CHECK (
                    "nota_total" BETWEEN 0 AND 30
                ),
                CONSTRAINT "ck_avaliacao_nota_equipe" CHECK (
                    "nota_equipe" BETWEEN 0 AND 10
                ),
                CONSTRAINT "ck_avaliacao_nota_mercado" CHECK (
                    "nota_mercado" BETWEEN 0 AND 10
                ),
                CONSTRAINT "ck_avaliacao_nota_inovacao" CHECK (
                    "nota_inovacao" BETWEEN 0 AND 10
                ),
                CONSTRAINT "PK_fd3e156019eb4b68c6c9f746d51" PRIMARY KEY ("id")
            )
        `);
        await queryRunner.query(`
            CREATE TABLE "banca" (
                "id" uuid NOT NULL DEFAULT gen_random_uuid(),
                "plano_de_negocio_id" uuid NOT NULL,
                "data_horario" TIMESTAMP WITH TIME ZONE NOT NULL,
                "link_reuniao" character varying(500) NOT NULL,
                "observacoes" text,
                "criado_em" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "REL_12ffbd9bbd2b86ca656d38d0cc" UNIQUE ("plano_de_negocio_id"),
                CONSTRAINT "PK_93330c245614eb3af36dfedc4d9" PRIMARY KEY ("id")
            )
        `);
        await queryRunner.query(`
            CREATE TABLE "documento" (
                "id" uuid NOT NULL DEFAULT gen_random_uuid(),
                "plano_de_negocio_id" uuid NOT NULL,
                "tipo_documento" character varying(30) NOT NULL,
                "versao" integer NOT NULL,
                "nome_arquivo" character varying(255) NOT NULL,
                "caminho_armazenamento" character varying(500) NOT NULL,
                "mime_type" character varying(100) NOT NULL,
                "tamanho_bytes" bigint NOT NULL,
                "hash_sha256" character(64) NOT NULL,
                "enviado_por" uuid NOT NULL,
                "enviado_em" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "uq_documento_versao" UNIQUE (
                    "plano_de_negocio_id",
                    "tipo_documento",
                    "versao"
                ),
                CONSTRAINT "ck_documento_tamanho" CHECK ("tamanho_bytes" > 0),
                CONSTRAINT "ck_documento_versao" CHECK ("versao" >= 1),
                CONSTRAINT "ck_documento_tipo" CHECK (
                    "tipo_documento" IN (
                        'PLANO_DE_NEGOCIO',
                        'DOCUMENTO_PESSOAL',
                        'COMPROVANTE',
                        'OUTRO'
                    )
                ),
                CONSTRAINT "PK_14a00534ba5a1136f420342c965" PRIMARY KEY ("id")
            )
        `);
        await queryRunner.query(`
            CREATE TABLE "historico_status" (
                "id" uuid NOT NULL DEFAULT gen_random_uuid(),
                "plano_de_negocio_id" uuid NOT NULL,
                "status_anterior" character varying(30),
                "status_novo" character varying(30) NOT NULL,
                "alterado_por" uuid,
                "justificativa" text,
                "alterado_em" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "ck_historico_transicao" CHECK (
                    "status_anterior" IS DISTINCT
                    FROM "status_novo"
                ),
                CONSTRAINT "ck_historico_status_novo" CHECK (
                    "status_novo" IN (
                        'SUBMETIDA',
                        'EM_MENTORIA',
                        'EM_AVALIACAO',
                        'AGENDADA_BANCA',
                        'APROVADA',
                        'REPROVADA'
                    )
                ),
                CONSTRAINT "ck_historico_status_anterior" CHECK (
                    "status_anterior" IS NULL
                    OR "status_anterior" IN (
                        'SUBMETIDA',
                        'EM_MENTORIA',
                        'EM_AVALIACAO',
                        'AGENDADA_BANCA',
                        'APROVADA',
                        'REPROVADA'
                    )
                ),
                CONSTRAINT "PK_1791a2349274227665a8eb90361" PRIMARY KEY ("id")
            )
        `);
        await queryRunner.query(`
            CREATE INDEX "ix_historico_plano_data" ON "historico_status" ("plano_de_negocio_id", "alterado_em")
        `);
        await queryRunner.query(`
            CREATE TABLE "mentoria" (
                "id" uuid NOT NULL DEFAULT gen_random_uuid(),
                "plano_de_negocio_id" uuid NOT NULL,
                "autor_id" uuid NOT NULL,
                "comentario" text NOT NULL,
                "data_hora_registro" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "PK_eb3479335b56e05a2d559d20cea" PRIMARY KEY ("id")
            )
        `);
        await queryRunner.query(`
            CREATE TABLE "triagem" (
                "id" uuid NOT NULL DEFAULT gen_random_uuid(),
                "plano_de_negocio_id" uuid NOT NULL,
                "gestor_id" uuid NOT NULL,
                "decisao" character varying(20) NOT NULL,
                "justificativa" text,
                "realizada_em" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "ck_triagem_justificativa" CHECK (
                    "decisao" = 'APROVADA'
                    OR (
                        "justificativa" IS NOT NULL
                        AND btrim("justificativa") <> ''
                    )
                ),
                CONSTRAINT "ck_triagem_decisao" CHECK (
                    "decisao" IN ('APROVADA', 'AJUSTE_SOLICITADO', 'REPROVADA')
                ),
                CONSTRAINT "PK_6168b2704c941f3c16611c6b883" PRIMARY KEY ("id")
            )
        `);
        await queryRunner.query(`
            CREATE TABLE "pendencia" (
                "id" uuid NOT NULL DEFAULT gen_random_uuid(),
                "triagem_id" uuid NOT NULL,
                "campo" character varying(100),
                "tipo_documento" character varying(30),
                "descricao" text NOT NULL,
                "resolvida_em" TIMESTAMP WITH TIME ZONE,
                "criada_em" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "ck_pendencia_alvo" CHECK (
                    "campo" IS NOT NULL
                    OR "tipo_documento" IS NOT NULL
                ),
                CONSTRAINT "ck_pendencia_tipo_documento" CHECK (
                    "tipo_documento" IS NULL
                    OR "tipo_documento" IN (
                        'PLANO_DE_NEGOCIO',
                        'DOCUMENTO_PESSOAL',
                        'COMPROVANTE',
                        'OUTRO'
                    )
                ),
                CONSTRAINT "PK_bcce5e11472a3fd4a54e53e7ebd" PRIMARY KEY ("id")
            )
        `);
        await queryRunner.query(`
            CREATE TABLE "projeto_ped" (
                "id" uuid NOT NULL DEFAULT gen_random_uuid(),
                "plano_de_negocio_id" uuid NOT NULL,
                "titulo_projeto" character varying(255) NOT NULL,
                "laboratorio_vinculado" character varying(200) NOT NULL,
                "coordenador_pesquisa" character varying(200) NOT NULL,
                "area_conhecimento" character varying(150),
                "criado_em" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "REL_2bbbc03d30249d85aa0a4f355e" UNIQUE ("plano_de_negocio_id"),
                CONSTRAINT "PK_89dea55ffe9e74adfda01f8aa23" PRIMARY KEY ("id")
            )
        `);
        await queryRunner.query(`
            ALTER TABLE "avaliador"
            ADD CONSTRAINT "FK_e8cbd26de2a2cfb92e725c1c553" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE CASCADE ON UPDATE NO ACTION
        `);
        await queryRunner.query(`
            ALTER TABLE "empreendedor"
            ADD CONSTRAINT "FK_4fd4278d929a9496da0fbefb170" FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE CASCADE ON UPDATE NO ACTION
        `);
        await queryRunner.query(`
            ALTER TABLE "plano_de_negocio"
            ADD CONSTRAINT "FK_abdffb83e032f73e9292e82b341" FOREIGN KEY ("edital_id") REFERENCES "edital"("id") ON DELETE RESTRICT ON UPDATE NO ACTION
        `);
        await queryRunner.query(`
            ALTER TABLE "plano_de_negocio"
            ADD CONSTRAINT "FK_14538a30289e0e4cc07ddb39fa1" FOREIGN KEY ("empreendedor_id") REFERENCES "empreendedor"("id") ON DELETE RESTRICT ON UPDATE NO ACTION
        `);
        await queryRunner.query(`
            ALTER TABLE "designacao_avaliador"
            ADD CONSTRAINT "FK_6b5b710bfd88d8f956b1d749cb5" FOREIGN KEY ("plano_de_negocio_id") REFERENCES "plano_de_negocio"("id") ON DELETE CASCADE ON UPDATE NO ACTION
        `);
        await queryRunner.query(`
            ALTER TABLE "designacao_avaliador"
            ADD CONSTRAINT "FK_9ccf163ec17557eece3d831319c" FOREIGN KEY ("avaliador_id") REFERENCES "avaliador"("id") ON DELETE RESTRICT ON UPDATE NO ACTION
        `);
        await queryRunner.query(`
            ALTER TABLE "designacao_avaliador"
            ADD CONSTRAINT "FK_02ca00771da69d7be318bda06ae" FOREIGN KEY ("designado_por") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE NO ACTION
        `);
        await queryRunner.query(`
            ALTER TABLE "avaliacao"
            ADD CONSTRAINT "FK_788369767a2f13b103866aee56a" FOREIGN KEY ("plano_de_negocio_id") REFERENCES "plano_de_negocio"("id") ON DELETE CASCADE ON UPDATE NO ACTION
        `);
        await queryRunner.query(`
            ALTER TABLE "avaliacao"
            ADD CONSTRAINT "FK_0897024fac4a1655bbf90cc6200" FOREIGN KEY ("avaliador_id") REFERENCES "avaliador"("id") ON DELETE RESTRICT ON UPDATE NO ACTION
        `);
        await queryRunner.query(`
            ALTER TABLE "avaliacao"
            ADD CONSTRAINT "fk_avaliacao_designacao" FOREIGN KEY ("plano_de_negocio_id", "avaliador_id") REFERENCES "designacao_avaliador"("plano_de_negocio_id", "avaliador_id") ON DELETE RESTRICT ON UPDATE NO ACTION
        `);
        await queryRunner.query(`
            ALTER TABLE "banca"
            ADD CONSTRAINT "FK_12ffbd9bbd2b86ca656d38d0cce" FOREIGN KEY ("plano_de_negocio_id") REFERENCES "plano_de_negocio"("id") ON DELETE CASCADE ON UPDATE NO ACTION
        `);
        await queryRunner.query(`
            ALTER TABLE "documento"
            ADD CONSTRAINT "FK_ca4c7ede105205c81d6a94fe3c4" FOREIGN KEY ("plano_de_negocio_id") REFERENCES "plano_de_negocio"("id") ON DELETE RESTRICT ON UPDATE NO ACTION
        `);
        await queryRunner.query(`
            ALTER TABLE "documento"
            ADD CONSTRAINT "FK_e13927cd9b4be989636f91d4d3d" FOREIGN KEY ("enviado_por") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE NO ACTION
        `);
        await queryRunner.query(`
            ALTER TABLE "historico_status"
            ADD CONSTRAINT "FK_53fbc9a5ee1bf6a9e429f2127bd" FOREIGN KEY ("plano_de_negocio_id") REFERENCES "plano_de_negocio"("id") ON DELETE RESTRICT ON UPDATE NO ACTION
        `);
        await queryRunner.query(`
            ALTER TABLE "historico_status"
            ADD CONSTRAINT "FK_b9db9a09191f099c1223e991415" FOREIGN KEY ("alterado_por") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE NO ACTION
        `);
        await queryRunner.query(`
            ALTER TABLE "mentoria"
            ADD CONSTRAINT "FK_a42af1175887d9ce093cecd0611" FOREIGN KEY ("plano_de_negocio_id") REFERENCES "plano_de_negocio"("id") ON DELETE CASCADE ON UPDATE NO ACTION
        `);
        await queryRunner.query(`
            ALTER TABLE "mentoria"
            ADD CONSTRAINT "FK_b5c4953e616126581f94a860c1c" FOREIGN KEY ("autor_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE NO ACTION
        `);
        await queryRunner.query(`
            ALTER TABLE "triagem"
            ADD CONSTRAINT "FK_024b01b408a84a4f33c66e27cc4" FOREIGN KEY ("plano_de_negocio_id") REFERENCES "plano_de_negocio"("id") ON DELETE RESTRICT ON UPDATE NO ACTION
        `);
        await queryRunner.query(`
            ALTER TABLE "triagem"
            ADD CONSTRAINT "FK_b155232879785f4a7d6576f0a4b" FOREIGN KEY ("gestor_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE NO ACTION
        `);
        await queryRunner.query(`
            ALTER TABLE "pendencia"
            ADD CONSTRAINT "FK_c91065f731f9f5464c0f38fcc0b" FOREIGN KEY ("triagem_id") REFERENCES "triagem"("id") ON DELETE RESTRICT ON UPDATE NO ACTION
        `);
        await queryRunner.query(`
            ALTER TABLE "projeto_ped"
            ADD CONSTRAINT "FK_2bbbc03d30249d85aa0a4f355ef" FOREIGN KEY ("plano_de_negocio_id") REFERENCES "plano_de_negocio"("id") ON DELETE CASCADE ON UPDATE NO ACTION
        `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "projeto_ped" DROP CONSTRAINT "FK_2bbbc03d30249d85aa0a4f355ef"
        `);
        await queryRunner.query(`
            ALTER TABLE "pendencia" DROP CONSTRAINT "FK_c91065f731f9f5464c0f38fcc0b"
        `);
        await queryRunner.query(`
            ALTER TABLE "triagem" DROP CONSTRAINT "FK_b155232879785f4a7d6576f0a4b"
        `);
        await queryRunner.query(`
            ALTER TABLE "triagem" DROP CONSTRAINT "FK_024b01b408a84a4f33c66e27cc4"
        `);
        await queryRunner.query(`
            ALTER TABLE "mentoria" DROP CONSTRAINT "FK_b5c4953e616126581f94a860c1c"
        `);
        await queryRunner.query(`
            ALTER TABLE "mentoria" DROP CONSTRAINT "FK_a42af1175887d9ce093cecd0611"
        `);
        await queryRunner.query(`
            ALTER TABLE "historico_status" DROP CONSTRAINT "FK_b9db9a09191f099c1223e991415"
        `);
        await queryRunner.query(`
            ALTER TABLE "historico_status" DROP CONSTRAINT "FK_53fbc9a5ee1bf6a9e429f2127bd"
        `);
        await queryRunner.query(`
            ALTER TABLE "documento" DROP CONSTRAINT "FK_e13927cd9b4be989636f91d4d3d"
        `);
        await queryRunner.query(`
            ALTER TABLE "documento" DROP CONSTRAINT "FK_ca4c7ede105205c81d6a94fe3c4"
        `);
        await queryRunner.query(`
            ALTER TABLE "banca" DROP CONSTRAINT "FK_12ffbd9bbd2b86ca656d38d0cce"
        `);
        await queryRunner.query(`
            ALTER TABLE "avaliacao" DROP CONSTRAINT "fk_avaliacao_designacao"
        `);
        await queryRunner.query(`
            ALTER TABLE "avaliacao" DROP CONSTRAINT "FK_0897024fac4a1655bbf90cc6200"
        `);
        await queryRunner.query(`
            ALTER TABLE "avaliacao" DROP CONSTRAINT "FK_788369767a2f13b103866aee56a"
        `);
        await queryRunner.query(`
            ALTER TABLE "designacao_avaliador" DROP CONSTRAINT "FK_02ca00771da69d7be318bda06ae"
        `);
        await queryRunner.query(`
            ALTER TABLE "designacao_avaliador" DROP CONSTRAINT "FK_9ccf163ec17557eece3d831319c"
        `);
        await queryRunner.query(`
            ALTER TABLE "designacao_avaliador" DROP CONSTRAINT "FK_6b5b710bfd88d8f956b1d749cb5"
        `);
        await queryRunner.query(`
            ALTER TABLE "plano_de_negocio" DROP CONSTRAINT "FK_14538a30289e0e4cc07ddb39fa1"
        `);
        await queryRunner.query(`
            ALTER TABLE "plano_de_negocio" DROP CONSTRAINT "FK_abdffb83e032f73e9292e82b341"
        `);
        await queryRunner.query(`
            ALTER TABLE "empreendedor" DROP CONSTRAINT "FK_4fd4278d929a9496da0fbefb170"
        `);
        await queryRunner.query(`
            ALTER TABLE "avaliador" DROP CONSTRAINT "FK_e8cbd26de2a2cfb92e725c1c553"
        `);
        await queryRunner.query(`
            DROP TABLE "projeto_ped"
        `);
        await queryRunner.query(`
            DROP TABLE "pendencia"
        `);
        await queryRunner.query(`
            DROP TABLE "triagem"
        `);
        await queryRunner.query(`
            DROP TABLE "mentoria"
        `);
        await queryRunner.query(`
            DROP INDEX "public"."ix_historico_plano_data"
        `);
        await queryRunner.query(`
            DROP TABLE "historico_status"
        `);
        await queryRunner.query(`
            DROP TABLE "documento"
        `);
        await queryRunner.query(`
            DROP TABLE "banca"
        `);
        await queryRunner.query(`
            DROP TABLE "avaliacao"
        `);
        await queryRunner.query(`
            DROP TABLE "designacao_avaliador"
        `);
        await queryRunner.query(`
            DROP INDEX "public"."ix_plano_status"
        `);
        await queryRunner.query(`
            DROP TABLE "plano_de_negocio"
        `);
        await queryRunner.query(`
            DROP TABLE "empreendedor"
        `);
        await queryRunner.query(`
            DROP TABLE "edital"
        `);
        await queryRunner.query(`
            DROP TABLE "avaliador"
        `);
        await queryRunner.query(`
            DROP TABLE "usuario"
        `);
    }

}
