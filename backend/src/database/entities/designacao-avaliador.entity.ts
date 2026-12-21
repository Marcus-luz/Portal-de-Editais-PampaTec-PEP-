import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from "typeorm";
import { Avaliador } from "./avaliador.entity";
import { PlanoDeNegocio } from "./plano-de-negocio.entity";
import { Usuario } from "./usuario.entity";

/** Atribuição formal do avaliador à proposta (RF08); base do RF09. */
@Entity("designacao_avaliador")
@Unique("uq_designacao_plano_avaliador", ["planoDeNegocioId", "avaliadorId"])
export class DesignacaoAvaliador {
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

  @Column({ name: "designado_por", type: "uuid" })
  designadoPorId!: string;

  @ManyToOne(() => Usuario, { onDelete: "RESTRICT" })
  @JoinColumn({ name: "designado_por" })
  designadoPor?: Usuario;

  @CreateDateColumn({ name: "designado_em", type: "timestamptz" })
  designadoEm!: Date;

  /** Nulo enquanto a designação está ativa. */
  @Column({ name: "revogado_em", type: "timestamptz", nullable: true })
  revogadoEm!: Date | null;
}
