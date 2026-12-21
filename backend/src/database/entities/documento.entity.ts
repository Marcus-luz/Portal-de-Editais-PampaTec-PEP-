import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from "typeorm";
import { TipoDocumento, sqlIn } from "../enums";
import { PlanoDeNegocio } from "./plano-de-negocio.entity";
import { Usuario } from "./usuario.entity";

/** Versão imutável de um arquivo da proposta (RF02). Somente INSERT. */
@Entity("documento")
@Unique("uq_documento_versao", ["planoDeNegocioId", "tipoDocumento", "versao"])
@Check("ck_documento_tipo", sqlIn("tipo_documento", TipoDocumento))
@Check("ck_documento_versao", `"versao" >= 1`)
@Check("ck_documento_tamanho", `"tamanho_bytes" > 0`)
export class Documento {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ name: "plano_de_negocio_id", type: "uuid" })
  planoDeNegocioId!: string;

  @ManyToOne(() => PlanoDeNegocio, { onDelete: "RESTRICT" })
  @JoinColumn({ name: "plano_de_negocio_id" })
  planoDeNegocio?: PlanoDeNegocio;

  @Column({ name: "tipo_documento", type: "varchar", length: 30 })
  tipoDocumento!: TipoDocumento;

  @Column({ type: "integer" })
  versao!: number;

  @Column({ name: "nome_arquivo", type: "varchar", length: 255 })
  nomeArquivo!: string;

  @Column({ name: "caminho_armazenamento", type: "varchar", length: 500 })
  caminhoArmazenamento!: string;

  @Column({ name: "mime_type", type: "varchar", length: 100 })
  mimeType!: string;

  /** bigint é retornado como string pelo driver pg. */
  @Column({ name: "tamanho_bytes", type: "bigint" })
  tamanhoBytes!: string;

  @Column({ name: "hash_sha256", type: "char", length: 64 })
  hashSha256!: string;

  @Column({ name: "enviado_por", type: "uuid" })
  enviadoPorId!: string;

  @ManyToOne(() => Usuario, { onDelete: "RESTRICT" })
  @JoinColumn({ name: "enviado_por" })
  enviadoPor?: Usuario;

  @CreateDateColumn({ name: "enviado_em", type: "timestamptz" })
  enviadoEm!: Date;
}
