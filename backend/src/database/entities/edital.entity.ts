import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from "typeorm";
import { TipoEdital, sqlIn } from "../enums";

@Entity("edital")
@Check("ck_edital_tipo", sqlIn("tipo_edital", TipoEdital))
export class Edital {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ name: "numero_edital", type: "varchar", length: 30 })
  numeroEdital!: string;

  @Column({ type: "integer" })
  ano!: number;

  @Column({ type: "varchar", length: 255 })
  titulo!: string;

  /** Modalidade que define o fluxo da proposta (RN04). */
  @Column({ name: "tipo_edital", type: "varchar", length: 30 })
  tipoEdital!: TipoEdital;

  @Column({ type: "text", nullable: true })
  descricao!: string | null;

  @Column({ name: "data_abertura", type: "timestamptz", nullable: true })
  dataAbertura!: Date | null;

  /** Nulo para editais de fluxo contínuo. */
  @Column({ name: "data_encerramento", type: "timestamptz", nullable: true })
  dataEncerramento!: Date | null;

  @Column({ type: "boolean", default: true })
  ativo!: boolean;

  @Column({ name: "rubrica", type: "jsonb", nullable: true })
  rubrica!: object | null;

  @CreateDateColumn({ name: "criado_em", type: "timestamptz" })
  criadoEm!: Date;
}
