import { Injectable } from '@nestjs/common'
import { DataSource } from 'typeorm'
import type { AuthUser } from '../auth/auth.types'

type TipoNotificacao =
  | 'PROPOSTA_RECEBIDA'
  | 'PRONTA_PARA_DESIGNACAO'
  | 'AVALIACAO_ENVIADA'
  | 'PROPOSTA_ATRIBUIDA'
  | 'RESULTADO_PUBLICADO'

export interface Notificacao {
  id: string
  tipo: TipoNotificacao
  propostaId: string
  titulo: string
  ocorreuEm: string
  lida: boolean
}

const TAMANHO_DA_PAGINA = 20

// Os eventos vêm do fluxo já gravado. Só as leituras precisam de novos registros.
// O horário da designação distingue uma reatribuição da designação anterior.
const EVENTOS_DA_CONTA = `
  WITH eventos (id, tipo, proposta_id, ocorreu_em) AS (
    SELECT 'submissao:' || h.id, 'PROPOSTA_RECEBIDA', h.plano_de_negocio_id, h.alterado_em
    FROM historico_status h
    WHERE $2 = 'GESTOR' AND h.status_novo = 'SUBMETIDO'

    UNION ALL

    SELECT 'triagem:' || h.id, 'PRONTA_PARA_DESIGNACAO', h.plano_de_negocio_id, h.alterado_em
    FROM historico_status h
    WHERE $2 = 'GESTOR' AND h.status_novo = 'EM_AVALIACAO'

    UNION ALL

    SELECT 'avaliacao:' || a.id, 'AVALIACAO_ENVIADA', a.plano_de_negocio_id, a.avaliado_em
    FROM avaliacao a
    WHERE $2 = 'GESTOR' AND NOT a.status_rascunho AND a.avaliado_em IS NOT NULL

    UNION ALL

    SELECT 'designacao:' || d.id || ':' || extract(epoch FROM d.designado_em),
           'PROPOSTA_ATRIBUIDA', d.plano_de_negocio_id, d.designado_em
    FROM designacao_avaliador d
    JOIN avaliador a ON a.id = d.avaliador_id
    WHERE $2 = 'AVALIADOR' AND a.usuario_id = $1 AND d.revogado_em IS NULL

    UNION ALL

    SELECT 'resultado:' || h.id, 'RESULTADO_PUBLICADO', p.id, h.alterado_em
    FROM historico_status h
    JOIN plano_de_negocio p ON p.id = h.plano_de_negocio_id
    JOIN empreendedor e ON e.id = p.empreendedor_id
    WHERE $2 = 'EMPREENDEDOR' AND e.usuario_id = $1
      AND h.status_novo = 'RESULTADO_PUBLICADO' AND p.status = 'RESULTADO_PUBLICADO'
  )
`

@Injectable()
export class NotificacoesService {
  constructor(private readonly banco: DataSource) {}

  async listar(usuario: AuthUser, antes?: string) {
    const [resultado] = await this.banco.query<{ naoLidas: number; itens: Notificacao[] }[]>(`
      ${EVENTOS_DA_CONTA},
      caixa AS (
        SELECT evento.*, p.titulo, leitura.lida_em IS NOT NULL AS lida
        FROM eventos evento
        JOIN plano_de_negocio p ON p.id = evento.proposta_id
        LEFT JOIN notificacao_leitura leitura ON leitura.usuario_id = $1 AND leitura.notificacao_id = evento.id
      ),
      pagina AS (
        SELECT * FROM caixa
        WHERE $3::text IS NULL OR (ocorreu_em, id) < (
          SELECT ocorreu_em, id FROM caixa WHERE id = $3
        )
        ORDER BY ocorreu_em DESC, id DESC
        LIMIT $4
      )
      SELECT
        (SELECT count(*)::int FROM caixa WHERE NOT lida) AS "naoLidas",
        COALESCE((SELECT jsonb_agg(jsonb_build_object(
          'id', id, 'tipo', tipo, 'propostaId', proposta_id, 'titulo', titulo,
          'ocorreuEm', ocorreu_em, 'lida', lida
        ) ORDER BY ocorreu_em DESC, id DESC) FROM pagina), '[]'::jsonb) AS itens
    `, [usuario.id, usuario.role, antes ?? null, TAMANHO_DA_PAGINA + 1])

    const itens = resultado.itens.slice(0, TAMANHO_DA_PAGINA)
    return {
      itens,
      naoLidas: resultado.naoLidas,
      proximo: resultado.itens.length > TAMANHO_DA_PAGINA ? itens.at(-1)?.id ?? null : null,
    }
  }

  async marcarComoLida(usuario: AuthUser, notificacaoId: string): Promise<void> {
    await this.banco.query(`
      ${EVENTOS_DA_CONTA}
      INSERT INTO notificacao_leitura (usuario_id, notificacao_id)
      SELECT $1, id FROM eventos WHERE id = $3
      ON CONFLICT DO NOTHING
    `, [usuario.id, usuario.role, notificacaoId])
  }
}
