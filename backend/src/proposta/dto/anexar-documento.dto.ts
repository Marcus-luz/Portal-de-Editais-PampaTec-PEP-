import { IsEnum } from 'class-validator'
import { TipoDocumento } from '../../database/enums'

export class AnexarDocumentoDto {
  @IsEnum(TipoDocumento, { message: 'Tipo de documento inválido.' })
  tipoDocumento!: TipoDocumento
}
