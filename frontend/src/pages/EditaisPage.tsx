import { useQuery } from '@tanstack/react-query'
import { FiArrowRight } from 'react-icons/fi'
import { Link } from 'react-router-dom'
import type { AuthUser } from '../auth'
import { ListaEditais } from '../manifestacao/ListaEditais'
import { listarEditais } from '../manifestacao/manifestacoes'

export function EditaisPage({ user }: { user: AuthUser }) {
  const consulta = useQuery({ queryKey: ['editais'], queryFn: listarEditais })

  return (
    <section className="pagina-editais" aria-labelledby="editais-titulo">
      <div className="pagina-cabecalho">
        <div>
          <h1 id="editais-titulo" className="pagina-titulo">Editais</h1>
          <p className="pagina-subtitulo">Editais com inscrições disponíveis no PampaTec.</p>
        </div>
      </div>

      {consulta.isPending && <p className="aviso" role="status">Carregando editais…</p>}

      {consulta.isError && (
        <p className="aviso aviso--erro" role="alert">
          Não foi possível carregar os editais. Tente novamente em instantes.
        </p>
      )}

      {consulta.isSuccess && (
        <ListaEditais
          editais={consulta.data}
          vazio={(
            <div className="vazio">
              <h2>Nenhum edital aberto</h2>
              <p>Quando houver um edital com inscrições abertas, ele aparece aqui.</p>
            </div>
          )}
          acoes={user.role === 'EMPREENDEDOR' ? (edital) => (
            <Link className="botao botao--contorno" to="/nova-inscricao" state={{ editalId: edital.id }}>
              Inscrever-se <FiArrowRight aria-hidden="true" />
            </Link>
          ) : undefined}
        />
      )}
    </section>
  )
}
