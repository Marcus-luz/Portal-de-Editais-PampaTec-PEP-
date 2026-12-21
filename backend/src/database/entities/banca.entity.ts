import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  OneToOne,
  PrimaryGeneratedColumn,
} from "typeorm";
import { PlanoDeNegocio } from "./plano-de-negocio.entity";

/** Defesa síncrona (pitch) da proposta, 0..1 por plano (US24). */
@Entity("banca")
export class Banca {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ name: "plano_de_negocio_id", type: "uuid" })
  planoDeNegocioId!: string;

  @OneToOne(() => PlanoDeNegocio, { onDelete: "CASCADE" })
  @JoinColumn({ name: "plano_de_negocio_id" })
  planoDeNegocio?: PlanoDeNegocio;

  @Column({ name: "data_horario", type: "timestamptz" })
  dataHorario!: Date;

  @Column({ name: "link_reuniao", type: "varchar", length: 500 })
  linkReuniao!: string;

  @Column({ type: "text", nullable: true })
  observacoes!: string | null;

  @CreateDateColumn({ name: "criado_em", type: "timestamptz" })
  criadoEm!: Date;
}
