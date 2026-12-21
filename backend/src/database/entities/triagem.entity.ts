import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from "typeorm";
import { DecisaoTriagem, sqlIn } from "../enums";
import { PlanoDeNegocio } from "./plano-de-negocio.entity";
import { Usuario } from "./usuario.entity";

/** Decisão formal do gestor na conferência documental (RF06). */
@Entity("triagem")
@Check("ck_triagem_decisao", sqlIn("decisao", DecisaoTriagem))
@Check(
  "ck_triagem_justificativa",
  `"decisao" = '${DecisaoTriagem.APROVADA}' OR ("justificativa" IS NOT NULL AND btrim("justificativa") <> '')`,
)
// RN01: só proposta de base tecnológica é aprovada na triagem.
@Check(
  "ck_triagem_elegibilidade",
  `"decisao" <> '${DecisaoTriagem.APROVADA}' OR "elegivel_base_tecnologica"`,
)
export class Triagem {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ name: "plano_de_negocio_id", type: "uuid" })
  planoDeNegocioId!: string;

  @ManyToOne(() => PlanoDeNegocio, { onDelete: "RESTRICT" })
  @JoinColumn({ name: "plano_de_negocio_id" })
  planoDeNegocio?: PlanoDeNegocio;

  @Column({ name: "gestor_id", type: "uuid" })
  gestorId!: string;

  @ManyToOne(() => Usuario, { onDelete: "RESTRICT" })
  @JoinColumn({ name: "gestor_id" })
  gestor?: Usuario;

  @Column({ type: "varchar", length: 20 })
  decisao!: DecisaoTriagem;

  /** Resultado da verificação de elegibilidade tecnológica (RN01). */
  @Column({ name: "elegivel_base_tecnologica", type: "boolean" })
  elegivelBaseTecnologica!: boolean;

  @Column({ type: "text", nullable: true })
  justificativa!: string | null;

  @CreateDateColumn({ name: "realizada_em", type: "timestamptz" })
  realizadaEm!: Date;
}
