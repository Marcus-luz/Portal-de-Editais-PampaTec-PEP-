import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { formatarData } from '../manifestacao/manifestacoes'
import { listarPropostasAtribuidas, type SituacaoDaAvaliacao } from '../proposta/propostas'
import { EtiquetaDeStatus } from './PropostaPage'

const ROTULO_DA_AVALIACAO: Record<SituacaoDaAvaliacao, string> = {
  NAO_INICIADA: 'Não iniciada',
  RASCUNHO: 'Em rascunho',
  FINALIZADA: 'Enviada',
}

/** Área de trabalho do avaliador: só as propostas designadas a ele (RF09). */
export function AtribuidasPage() {
  const consulta = useQuery({ queryKey: ['propostas-atribuidas'], queryFn: listarPropostasAtribuidas })
  const propostas = consulta.data

  return (
    <section aria-labelledby="atribuidas-titulo">
      <div className="pagina-cabecalho">
        <div>
          <h1 id="atribuidas-titulo" className="pagina-titulo">Propostas atribuídas</h1>
          <p className="pagina-subtitulo">
            Propostas que o PampaTec designou para a sua avaliação. Abra uma proposta para ver os dados e os documentos.
          </p>
        </div>
      </div>

      {consulta.isPending && <p className="aviso" role="status">Carregando as propostas…</p>}
      {consulta.isError && (
        <p className="aviso aviso--erro" role="alert">
          Não foi possível carregar as propostas. Atualize a página para tentar de novo.
        </p>
      )}

      {propostas && propostas.length === 0 && (
        <div className="vazio">
          <h2>Nenhuma proposta atribuída a você</h2>
          <p>Quando o PampaTec designar uma proposta para a sua avaliação, ela aparece aqui.</p>
        </div>
      )}

      {propostas && propostas.length > 0 && (
        <div className="card painel">
          <div className="tabela-rolagem" role="region" aria-label="Tabela de propostas atribuídas; deslize horizontalmente para ver todas as colunas" tabIndex={0}>
            <table className="tabela">
              <caption className="visualmente-oculto">Propostas atribuídas a você, com a situação da sua avaliação</caption>
              <thead>
                <tr>
                  <th scope="col">Título</th>
                  <th scope="col">Edital</th>
                  <th scope="col">Status</th>
                  <th scope="col">Sua avaliação</th>
                  <th scope="col">Designada em</th>
                </tr>
              </thead>
              <tbody>
                {propostas.map((proposta) => (
                  <tr key={proposta.id}>
                    <th scope="row">
                      <Link to={`/propostas/${proposta.id}`}>{proposta.titulo}</Link>
                    </th>
                    <td>{proposta.edital ? `${proposta.edital.numeroEdital} – ${proposta.edital.titulo}` : '—'}</td>
                    <td><EtiquetaDeStatus status={proposta.status} /></td>
                    <td>{ROTULO_DA_AVALIACAO[proposta.avaliacao]}</td>
                    <td>{formatarData(proposta.designadoEm)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  )
}
