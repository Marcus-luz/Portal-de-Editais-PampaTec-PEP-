import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  OneToOne,
  PrimaryGeneratedColumn,
} from "typeorm";
import { Usuario } from "./usuario.entity";

@Entity("avaliador")
export class Avaliador {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ name: "usuario_id", type: "uuid" })
  usuarioId!: string;

  @OneToOne(() => Usuario, { onDelete: "CASCADE" })
  @JoinColumn({ name: "usuario_id" })
  usuario?: Usuario;

  @Column({ type: "varchar", length: 150, nullable: true })
  instituicao!: string | null;

  @Column({ name: "area_expertise", type: "varchar", length: 150, nullable: true })
  areaExpertise!: string | null;

  @Column({ type: "text", nullable: true })
  biografia!: string | null;

  @CreateDateColumn({ name: "criado_em", type: "timestamptz" })
  criadoEm!: Date;
}
