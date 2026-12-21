import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  OneToOne,
  PrimaryGeneratedColumn,
} from "typeorm";
import { Usuario } from "./usuario.entity";

@Entity("empreendedor")
export class Empreendedor {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ name: "usuario_id", type: "uuid" })
  usuarioId!: string;

  @OneToOne(() => Usuario, { onDelete: "CASCADE" })
  @JoinColumn({ name: "usuario_id" })
  usuario?: Usuario;

  /** CPF ou CNPJ (RN03). */
  @Column({ name: "cpf_cnpj", type: "varchar", length: 18, unique: true })
  cpfCnpj!: string;

  @Column({ name: "razao_social", type: "varchar", length: 200, nullable: true })
  razaoSocial!: string | null;

  @Column({ type: "varchar", length: 20, nullable: true })
  telefone!: string | null;

  /** Prazo de 60 dias para formalizar o CNPJ após aprovação (RN03). */
  @Column({ name: "data_limite_cnpj", type: "timestamptz", nullable: true })
  dataLimiteCnpj!: Date | null;

  @CreateDateColumn({ name: "criado_em", type: "timestamptz" })
  criadoEm!: Date;
}
