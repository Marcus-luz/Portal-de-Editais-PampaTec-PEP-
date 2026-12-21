import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from "typeorm";
import { TipoUsuario, sqlIn } from "../enums";

@Entity("usuario")
@Check("ck_usuario_tipo", sqlIn("tipo_usuario", TipoUsuario))
export class Usuario {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ type: "varchar", length: 200 })
  nome!: string;

  @Column({ type: "varchar", length: 254, unique: true })
  email!: string;

  @Column({ name: "senha_hash", type: "varchar", length: 255, nullable: true })
  senhaHash!: string | null;

  @Column({
    name: "google_sub",
    type: "varchar",
    length: 255,
    nullable: true,
    unique: true,
  })
  googleSub!: string | null;

  @Column({ name: "tipo_usuario", type: "varchar", length: 30 })
  tipoUsuario!: TipoUsuario;

  @Column({ type: "boolean", default: true })
  ativo!: boolean;

  @CreateDateColumn({ name: "criado_em", type: "timestamptz" })
  criadoEm!: Date;

  @UpdateDateColumn({ name: "atualizado_em", type: "timestamptz" })
  atualizadoEm!: Date;
}
