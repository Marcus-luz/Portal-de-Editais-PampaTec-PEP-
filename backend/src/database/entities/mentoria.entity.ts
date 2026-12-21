import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from "typeorm";
import { PlanoDeNegocio } from "./plano-de-negocio.entity";
import { Usuario } from "./usuario.entity";

/** Orientações imutáveis do loop de mentoria (US22, US23). Somente INSERT. */
@Entity("mentoria")
export class Mentoria {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ name: "plano_de_negocio_id", type: "uuid" })
  planoDeNegocioId!: string;

  @ManyToOne(() => PlanoDeNegocio, { onDelete: "CASCADE" })
  @JoinColumn({ name: "plano_de_negocio_id" })
  planoDeNegocio?: PlanoDeNegocio;

  @Column({ name: "autor_id", type: "uuid" })
  autorId!: string;

  @ManyToOne(() => Usuario, { onDelete: "RESTRICT" })
  @JoinColumn({ name: "autor_id" })
  autor?: Usuario;

  @Column({ type: "text" })
  comentario!: string;

  @CreateDateColumn({ name: "data_hora_registro", type: "timestamptz" })
  dataHoraRegistro!: Date;
}
