import { Column, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm'

export interface CriterioConfigurado {
  id: string
  nome: string
  descricao: string
  peso: number
  notaMinima: number
  notaMaxima: number
}

@Entity('rubrica_configurada')
export class RubricaConfigurada {
  @PrimaryColumn({ type: 'varchar', length: 40 })
  id!: string

  @Column({ type: 'varchar', length: 255 })
  nome!: string

  @Column({ name: 'pontuacao_maxima', type: 'smallint', default: 5 })
  pontuacaoMaxima!: number

  @Column({ type: 'jsonb' })
  criterios!: CriterioConfigurado[]

  @UpdateDateColumn({ name: 'atualizado_em', type: 'timestamptz' })
  atualizadoEm!: Date
}
