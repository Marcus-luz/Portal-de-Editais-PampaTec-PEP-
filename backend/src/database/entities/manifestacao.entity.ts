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
import { StatusManifestacao, sqlIn } from "../enums";
import { Edital } from "./edital.entity";
import { Usuario } from "./usuario.entity";

/** Manifestação inicial de interesse do empreendedor. */
@Entity("manifestacao")
@Index("ix_manifestacao_usuario", ["usuarioId"])
@Check("ck_manifestacao_status", sqlIn("status", StatusManifestacao))
export class Manifestacao {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ name: "nome_empreendedor", type: "varchar", length: 200 })
  nomeEmpreendedor!: string;

  @Column({ name: "titulo_proposta", type: "varchar", length: 255 })
  tituloProposta!: string;

  @Column({ name: "base_tecnologica", type: "text" })
  baseTecnologica!: string;

  @Column({ name: "edital_id", type: "uuid" })
  editalId!: string;

  @ManyToOne(() => Edital, { onDelete: "RESTRICT" })
  @JoinColumn({
    name: "edital_id",
    foreignKeyConstraintName: "FK_manifestacao_edital",
  })
  edital?: Edital;

  /**
   * Usuário (empreendedor) que registrou a manifestação. Nulo apenas nos
   * registros anteriores à exigência de login.
   */
  @Column({ name: "usuario_id", type: "uuid", nullable: true })
  usuarioId!: string | null;

  @ManyToOne(() => Usuario, { onDelete: "RESTRICT", nullable: true })
  @JoinColumn({
    name: "usuario_id",
    foreignKeyConstraintName: "FK_manifestacao_usuario",
  })
  usuario?: Usuario | null;

  @Column({
    type: "varchar",
    length: 30,
    default: StatusManifestacao.MANIFESTACAO_REGISTRADA,
  })
  status!: StatusManifestacao;

  @CreateDateColumn({ name: "criado_em", type: "timestamptz" })
  criadoEm!: Date;
}
