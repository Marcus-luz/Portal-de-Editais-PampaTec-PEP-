import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  OneToOne,
  PrimaryGeneratedColumn,
} from "typeorm";
import { PlanoDeNegocio } from "./plano-de-negocio.entity";

/** Vínculo acadêmico de P&D exigido para Empresas Associadas (Edital 271/2019). */
@Entity("projeto_ped")
export class ProjetoPed {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ name: "plano_de_negocio_id", type: "uuid" })
  planoDeNegocioId!: string;

  @OneToOne(() => PlanoDeNegocio, { onDelete: "CASCADE" })
  @JoinColumn({ name: "plano_de_negocio_id" })
  planoDeNegocio?: PlanoDeNegocio;

  @Column({ name: "titulo_projeto", type: "varchar", length: 255 })
  tituloProjeto!: string;

  @Column({ name: "laboratorio_vinculado", type: "varchar", length: 200 })
  laboratorioVinculado!: string;

  @Column({ name: "coordenador_pesquisa", type: "varchar", length: 200 })
  coordenadorPesquisa!: string;

  @Column({ name: "area_conhecimento", type: "varchar", length: 150, nullable: true })
  areaConhecimento!: string | null;

  @CreateDateColumn({ name: "criado_em", type: "timestamptz" })
  criadoEm!: Date;
}
