import { IsUUID } from 'class-validator'

export class DesignarAvaliadorDto {
  /** Usuário com perfil de avaliador. */
  @IsUUID('4', { message: 'Avaliador inválido.' })
  usuarioId!: string
}
