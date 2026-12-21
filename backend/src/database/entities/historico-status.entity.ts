import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from "typeorm";
import { StatusHistorico, StatusProposta, sqlIn } from "../enums";
import { PlanoDeNegocio } from "./plano-de-negocio.entity";
import { Usuario } from "./usuario.entity";

/**
 * Trilha append-only das etapas da proposta (RF03, RF07, RNF-RAS).
 * Deve ser gravada na mesma transação que altera plano_de_negocio.status;
 * quem grava é o FluxoService. UPDATE e DELETE são bloqueados por trigger.
 */
@Entity("historico_status")
@Index("ix_historico_plano_data", ["planoDeNegocioId", "alteradoEm"])
@Check(
  "ck_historico_status_anterior",
  `"status_anterior" IS NULL OR ${sqlIn("status_anterior", StatusHistorico)}`,
)
@Check("ck_historico_status_novo", sqlIn("status_novo", StatusHistorico))
@Check(
  "ck_historico_transicao",
  `"status_anterior" IS DISTINCT FROM "status_novo"`,
)
export class HistoricoStatus {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ name: "plano_de_negocio_id", type: "uuid" })
  planoDeNegocioId!: string;

  @ManyToOne(() => PlanoDeNegocio, { onDelete: "RESTRICT" })
  @JoinColumn({ name: "plano_de_negocio_id" })
  planoDeNegocio?: PlanoDeNegocio;

  /** Nulo no evento de criação (manifestação, RF01). */
  @Column({
    name: "status_anterior",
    type: "varchar",
    length: 30,
    nullable: true,
  })
  statusAnterior!: StatusProposta | null;

  @Column({ name: "status_novo", type: "varchar", length: 30 })
  statusNovo!: StatusProposta;

  /** Nulo quando a transição é automática. */
  @Column({ name: "alterado_por", type: "uuid", nullable: true })
  alteradoPorId!: string | null;

  @ManyToOne(() => Usuario, { onDelete: "RESTRICT", nullable: true })
  @JoinColumn({ name: "alterado_por" })
  alteradoPor?: Usuario | null;

  @Column({ type: "text", nullable: true })
  justificativa!: string | null;

  @CreateDateColumn({ name: "alterado_em", type: "timestamptz" })
  alteradoEm!: Date;
}
