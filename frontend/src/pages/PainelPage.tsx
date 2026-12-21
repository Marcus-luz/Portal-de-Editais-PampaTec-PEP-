import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { FiChevronLeft, FiChevronRight } from 'react-icons/fi'
import { Link } from 'react-router-dom'
import { formatarData } from '../manifestacao/manifestacoes'
import { listarPropostasDoPainel } from '../proposta/propostas'
import { EtiquetaDeStatus } from './PropostaPage'

const POR_PAGINA = 20

/** Painel do gestor: propostas enviadas, com etapa e status (RF05). */
export function PainelPage() {
  const [pagina, setPagina] = useState(1)
  const consulta = useQuery({
    queryKey: ['painel-propostas', pagina],
    queryFn: () => listarPropostasDoPainel(pagina, POR_PAGINA),
    // Mantém a tabela na tela enquanto a outra página carrega.
    placeholderData: keepPreviousData,
  })

  const dados = consulta.data
  const paginas = dados ? Math.max(1, Math.ceil(dados.total / dados.porPagina)) : 1

  return (
    <section aria-labelledby="painel-titulo">
      <div className="pagina-cabecalho">
        <div>
          <h1 id="painel-titulo" className="pagina-titulo">Propostas</h1>
          <p className="pagina-subtitulo">Propostas enviadas ao PampaTec, da mais recente para a mais antiga. Abra uma proposta para ver os dados e fazer a triagem.</p>
        </div>
      </div>

      {consulta.isPending && <p className="aviso" role="status">Carregando as propostas…</p>}
      {consulta.isError && (
        <p className="aviso aviso--erro" role="alert">
          Não foi possível carregar as propostas. Atualize a página para tentar de novo.
        </p>
      )}

      {dados && dados.total === 0 && (
        <div className="vazio">
          <h2>Nenhuma proposta enviada ainda</h2>
          <p>As propostas aparecem aqui assim que os empreendedores as enviam.</p>
        </div>
      )}

      {dados && dados.total > 0 && (
        <div className="card painel">
          <div className="tabela-rolagem" role="region" aria-label="Tabela de propostas; deslize horizontalmente para ver todas as colunas" tabIndex={0}>
            <table className="tabela">
              <caption className="visualmente-oculto">Propostas enviadas, com etapa atual e status</caption>
              <thead>
                <tr>
                  <th scope="col">Título</th>
                  <th scope="col">Empreendedor</th>
                  <th scope="col">Edital</th>
                  <th scope="col">Etapa atual</th>
                  <th scope="col">Status</th>
                  <th scope="col">Enviada em</th>
                </tr>
              </thead>
              <tbody>
                {dados.itens.map((proposta) => (
                  <tr key={proposta.id}>
                    <th scope="row">
                      <Link to={`/propostas/${proposta.id}`}>{proposta.titulo}</Link>
                    </th>
                    <td>{proposta.empreendedor || '—'}</td>
                    <td>{proposta.edital ? `${proposta.edital.numeroEdital} – ${proposta.edital.titulo}` : '—'}</td>
                    <td>{proposta.etapa.rotulo}</td>
                    <td><EtiquetaDeStatus status={proposta.status} /></td>
                    <td>{proposta.submetidoEm ? formatarData(proposta.submetidoEm) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <nav className="paginacao" aria-label="Páginas da lista de propostas">
            <span role="status">
              Página {dados.pagina} de {paginas} · {dados.total} {dados.total === 1 ? 'proposta' : 'propostas'}
            </span>
            {paginas > 1 && (
              <div className="paginacao__botoes">
                <button
                  className="botao botao--contorno"
                  type="button"
                  disabled={pagina <= 1 || consulta.isFetching}
                  onClick={() => setPagina(pagina - 1)}
                >
                  <FiChevronLeft aria-hidden="true" />
                  Anterior
                </button>
                <button
                  className="botao botao--contorno"
                  type="button"
                  disabled={pagina >= paginas || consulta.isFetching}
                  onClick={() => setPagina(pagina + 1)}
                >
                  Próxima
                  <FiChevronRight aria-hidden="true" />
                </button>
              </div>
            )}
          </nav>
        </div>
      )}
    </section>
  )
}
