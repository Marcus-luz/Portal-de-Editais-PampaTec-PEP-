import { useQueryClient } from '@tanstack/react-query'
import { Link, useLocation } from 'react-router-dom'
import type { AuthUser } from '../auth'
import { ManifestacaoForm } from '../manifestacao/ManifestacaoForm'

export function NovaInscricaoPage({ user }: { user: AuthUser }) {
  const queryClient = useQueryClient()
  const editalId = (useLocation().state as { editalId?: string } | null)?.editalId

  return (
    <section aria-labelledby="inscricao-titulo">
      <div className="pagina-cabecalho">
        <div>
          <h1 id="inscricao-titulo" className="pagina-titulo">Nova Inscrição</h1>
          <p className="pagina-subtitulo">
            Registre sua manifestação de interesse. Depois você acompanha tudo em{' '}
            <Link to="/minhas-propostas">Minhas Propostas</Link>.
          </p>
        </div>
      </div>

      <ManifestacaoForm
        nomeInicial={user.name}
        editalInicial={editalId}
        onRegistrada={() => queryClient.invalidateQueries({ queryKey: ['minhas-manifestacoes'] })}
      />
    </section>
  )
}
