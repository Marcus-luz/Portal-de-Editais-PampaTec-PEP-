import {
  Check,
  Column,
  Entity,
  ForeignKey,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from "typeorm";
import { Avaliador } from "./avaliador.entity";
import { DesignacaoAvaliador } from "./designacao-avaliador.entity";
import { PlanoDeNegocio } from "./plano-de-negocio.entity";

/**
 * Avaliação de um avaliador designado (RF10, RF11, RF25).
 */
@Entity("avaliacao")
@Unique("uq_avaliacao_plano_avaliador", ["planoDeNegocioId", "avaliadorId"])
// RF09: só é possível avaliar proposta para a qual o avaliador foi designado.
@ForeignKey(
  () => DesignacaoAvaliador,
  ["planoDeNegocioId", "avaliadorId"],
  ["planoDeNegocioId", "avaliadorId"],
  { name: "fk_avaliacao_designacao", onDelete: "RESTRICT" },
)
// As colunas legadas guardam apenas notas na escala da rubrica do MVP.
@Check("ck_avaliacao_nota_inovacao", `"nota_inovacao" BETWEEN 0 AND 5`)
@Check("ck_avaliacao_nota_modelo_negocio", `"nota_modelo_negocio" BETWEEN 0 AND 5`)
@Check("ck_avaliacao_nota_equipe", `"nota_equipe" BETWEEN 0 AND 5`)
@Check("ck_avaliacao_nota_impacto", `"nota_impacto" BETWEEN 0 AND 5`)
@Check("ck_avaliacao_nota_viabilidade", `"nota_viabilidade" BETWEEN 0 AND 5`)
@Check("ck_avaliacao_nota_total", `"nota_total" BETWEEN 0 AND 100`)
// O serviço valida os critérios do snapshot. Registros antigos usam as colunas legadas.
@Check(
  "ck_avaliacao_envio_final",
  `"status_rascunho" OR (
    "parecer_descritivo" IS NOT NULL AND btrim("parecer_descritivo") <> ''
    AND "nota_total" IS NOT NULL AND "avaliado_em" IS NOT NULL
    AND CASE WHEN "rubrica_snapshot" IS NULL AND "notas_json" IS NULL THEN
      "nota_inovacao" IS NOT NULL AND "nota_modelo_negocio" IS NOT NULL
      AND "nota_equipe" IS NOT NULL AND "nota_impacto" IS NOT NULL
      AND "nota_viabilidade" IS NOT NULL
    ELSE
      "rubrica_snapshot" IS NOT NULL AND jsonb_typeof("rubrica_snapshot") = 'object'
      AND "notas_json" IS NOT NULL AND jsonb_typeof("notas_json") = 'object'
      AND "notas_json" <> '{}'::jsonb
    END
  )`,
)
export class Avaliacao {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ name: "plano_de_negocio_id", type: "uuid" })
  planoDeNegocioId!: string;

  @ManyToOne(() => PlanoDeNegocio, { onDelete: "CASCADE" })
  @JoinColumn({ name: "plano_de_negocio_id" })
  planoDeNegocio?: PlanoDeNegocio;

  @Column({ name: "avaliador_id", type: "uuid" })
  avaliadorId!: string;

  @ManyToOne(() => Avaliador, { onDelete: "RESTRICT" })
  @JoinColumn({ name: "avaliador_id" })
  avaliador?: Avaliador;

  /** Rubrica usada nesta avaliação (ver `avaliacao/rubrica.ts`). */
  @Column({ name: "rubrica_id", type: "varchar", length: 40 })
  rubricaId!: string;

  @Column({ name: "rubrica_snapshot", type: "jsonb", nullable: true })
  rubricaSnapshot!: object | null;

  @Column({ name: "notas_json", type: "jsonb", nullable: true })
  notasJson!: Record<string, number | null> | null;

  @Column({ name: "nota_inovacao", type: "smallint", nullable: true })
  notaInovacao!: number | null;

  @Column({ name: "nota_modelo_negocio", type: "smallint", nullable: true })
  notaModeloNegocio!: number | null;

  @Column({ name: "nota_equipe", type: "smallint", nullable: true })
  notaEquipe!: number | null;

  @Column({ name: "nota_impacto", type: "smallint", nullable: true })
  notaImpacto!: number | null;

  @Column({ name: "nota_viabilidade", type: "smallint", nullable: true })
  notaViabilidade!: number | null;

  /**
   * Pontuação total (RF11): soma de nota × peso, calculada no backend.
   * Coluna numeric: o driver pg devolve como string.
   */
  @Column({
    name: "nota_total",
    type: "numeric",
    precision: 5,
    scale: 2,
    nullable: true,
  })
  notaTotal!: string | null;

  @Column({ name: "parecer_descritivo", type: "text", nullable: true })
  parecerDescritivo!: string | null;

  @Column({ name: "status_rascunho", type: "boolean", default: true })
  statusRascunho!: boolean;

  @UpdateDateColumn({ name: "atualizado_em", type: "timestamptz" })
  atualizadoEm!: Date;

  @Column({ name: "avaliado_em", type: "timestamptz", nullable: true })
  avaliadoEm!: Date | null;
}
