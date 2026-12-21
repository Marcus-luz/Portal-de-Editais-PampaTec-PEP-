import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToOne,
  PrimaryGeneratedColumn,
} from "typeorm";
import { ResultadoDaDecisao, sqlIn } from "../enums";
import { PlanoDeNegocio } from "./plano-de-negocio.entity";
import { Usuario } from "./usuario.entity";

/**
 * Decisão sobre a proposta depois da consolidação das avaliações (RF12,
 * RF13). Fica separada do status: `DECISAO_REGISTRADA` não diz se a proposta
 * foi selecionada, e o empreendedor só vê a decisão depois da publicação.
 */
@Entity("decisao")
@Check("ck_decisao_resultado", sqlIn("resultado", ResultadoDaDecisao))
// RN06: só é selecionada a proposta que atinge os mínimos.
@Check(
  "ck_decisao_minimos",
  `"resultado" <> '${ResultadoDaDecisao.SELECIONADA}' OR "atende_minimos"`,
)
@Check(
  "ck_decisao_justificativa",
  `"resultado" = '${ResultadoDaDecisao.SELECIONADA}' OR ("justificativa" IS NOT NULL AND btrim("justificativa") <> '')`,
)
@Check("ck_decisao_pontuacao", `"pontuacao_total" BETWEEN 0 AND 100`)
export class Decisao {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  /** Uma decisão por proposta. */
  @Column({ name: "plano_de_negocio_id", type: "uuid", unique: true })
  planoDeNegocioId!: string;

  @OneToOne(() => PlanoDeNegocio, { onDelete: "RESTRICT" })
  @JoinColumn({ name: "plano_de_negocio_id" })
  planoDeNegocio?: PlanoDeNegocio;

  @Column({ type: "varchar", length: 20 })
  resultado!: ResultadoDaDecisao;

  @Column({ type: "text", nullable: true })
  justificativa!: string | null;

  /** Rubrica usada na consolidação (ver `avaliacao/rubrica.ts`). */
  @Column({ name: "rubrica_id", type: "varchar", length: 40 })
  rubricaId!: string;

  /** Média de cada critério entre as avaliações usadas. */
  @Column({ name: "medias_por_criterio", type: "jsonb" })
  mediasPorCriterio!: Record<string, number>;

  /** Pontuação consolidada na escala da rubrica. Coluna numeric: vem como string. */
  @Column({ name: "pontuacao_total", type: "numeric", precision: 5, scale: 2 })
  pontuacaoTotal!: string;

  /** Resultado da conferência da RN06 no momento da decisão. */
  @Column({ name: "atende_minimos", type: "boolean" })
  atendeMinimos!: boolean;

  /** Avaliações finalizadas que fundamentaram a decisão. */
  @Column({ name: "avaliacoes_utilizadas", type: "uuid", array: true })
  avaliacoesUtilizadas!: string[];

  @Column({ name: "decidido_por", type: "uuid" })
  decididoPorId!: string;

  @ManyToOne(() => Usuario, { onDelete: "RESTRICT" })
  @JoinColumn({ name: "decidido_por" })
  decididoPor?: Usuario;

  @CreateDateColumn({ name: "decidido_em", type: "timestamptz" })
  decididoEm!: Date;
}
