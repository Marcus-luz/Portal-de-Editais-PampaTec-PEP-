import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from "typeorm";
import { PotencialPoluidor, StatusProposta, sqlIn } from "../enums";
import { Edital } from "./edital.entity";
import { Empreendedor } from "./empreendedor.entity";
import { Manifestacao } from "./manifestacao.entity";

/**
 * Proposta do empreendedor (RF02). Nasce como rascunho a partir de uma
 * manifestação de interesse e entra no processo quando é submetida.
 */
@Entity("plano_de_negocio")
@Unique("uq_plano_manifestacao", ["manifestacaoId"])
@Check(
  "ck_plano_potencial_poluidor",
  sqlIn("potencial_poluidor", PotencialPoluidor),
)
@Check("ck_plano_status", sqlIn("status", StatusProposta))
// Só o rascunho pode ficar com os campos obrigatórios em branco.
@Check(
  "ck_plano_campos_da_submissao",
  `"status" = 'RASCUNHO' OR ("resumo_executivo" IS NOT NULL AND "potencial_poluidor" IS NOT NULL)`,
)
export class PlanoDeNegocio {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ name: "edital_id", type: "uuid" })
  editalId!: string;

  @ManyToOne(() => Edital, { onDelete: "RESTRICT" })
  @JoinColumn({ name: "edital_id" })
  edital?: Edital;

  @Column({ name: "empreendedor_id", type: "uuid" })
  empreendedorId!: string;

  @ManyToOne(() => Empreendedor, { onDelete: "RESTRICT" })
  @JoinColumn({ name: "empreendedor_id" })
  empreendedor?: Empreendedor;

  /** Manifestação de origem; cada manifestação gera no máximo uma proposta. */
  @Column({ name: "manifestacao_id", type: "uuid" })
  manifestacaoId!: string;

  @ManyToOne(() => Manifestacao, { onDelete: "RESTRICT" })
  @JoinColumn({
    name: "manifestacao_id",
    foreignKeyConstraintName: "FK_plano_manifestacao",
  })
  manifestacao?: Manifestacao;

  @Column({ type: "varchar", length: 255 })
  titulo!: string;

  @Column({ name: "resumo_executivo", type: "text", nullable: true })
  resumoExecutivo!: string | null;

  @Column({
    name: "potencial_poluidor",
    type: "varchar",
    length: 20,
    nullable: true,
  })
  potencialPoluidor!: PotencialPoluidor | null;

  /**
   * Respostas das demais perguntas do plano de negócio, pela chave da
   * pergunta (ver `proposta/formulario.ts`). Só entram respostas preenchidas.
   */
  @Column({ type: "jsonb", default: () => "'{}'" })
  respostas!: Record<string, string>;

  /** Etapa atual; a trilha completa fica em historico_status (RF07). */
  @Index("ix_plano_status")
  @Column({
    type: "varchar",
    length: 30,
    default: StatusProposta.RASCUNHO,
  })
  status!: StatusProposta;

  @CreateDateColumn({ name: "criado_em", type: "timestamptz" })
  criadoEm!: Date;

  /** Data da primeira submissão; nulo enquanto a proposta é rascunho. */
  @Column({ name: "submetido_em", type: "timestamptz", nullable: true })
  submetidoEm!: Date | null;

  @UpdateDateColumn({ name: "atualizado_em", type: "timestamptz" })
  atualizadoEm!: Date;
}
