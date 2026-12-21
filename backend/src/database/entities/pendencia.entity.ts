import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from "typeorm";
import { TipoDocumento, sqlIn } from "../enums";
import { Triagem } from "./triagem.entity";

/** Item de correção apontado por uma triagem (RF04). */
@Entity("pendencia")
@Check(
  "ck_pendencia_tipo_documento",
  `"tipo_documento" IS NULL OR ${sqlIn("tipo_documento", TipoDocumento)}`,
)
@Check(
  "ck_pendencia_alvo",
  `"campo" IS NOT NULL OR "tipo_documento" IS NOT NULL`,
)
export class Pendencia {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ name: "triagem_id", type: "uuid" })
  triagemId!: string;

  @ManyToOne(() => Triagem, { onDelete: "RESTRICT" })
  @JoinColumn({ name: "triagem_id" })
  triagem?: Triagem;

  /** Campo do formulário a corrigir (ex.: resumo_executivo). */
  @Column({ type: "varchar", length: 100, nullable: true })
  campo!: string | null;

  @Column({ name: "tipo_documento", type: "varchar", length: 30, nullable: true })
  tipoDocumento!: TipoDocumento | null;

  @Column({ type: "text" })
  descricao!: string;

  /** Nulo enquanto a pendência está em aberto. */
  @Column({ name: "resolvida_em", type: "timestamptz", nullable: true })
  resolvidaEm!: Date | null;

  @CreateDateColumn({ name: "criada_em", type: "timestamptz" })
  criadaEm!: Date;
}
