import { useQuery } from '@tanstack/react-query'
import { FiArrowRight, FiCheckCircle, FiPlusSquare } from 'react-icons/fi'
import { Link } from 'react-router-dom'
import { formatarData, listarMinhasManifestacoes } from '../manifestacao/manifestacoes'
import { listarMinhasPropostas, type ResumoDaProposta } from '../proposta/propostas'
import { EtiquetaDeStatus } from './PropostaPage'

/** Próximo passo da inscrição, conforme a situação da proposta. */
function Acao({ manifestacaoId, proposta }: { manifestacaoId: string; proposta?: ResumoDaProposta }) {
  if (!proposta) {
    return (
      <Link className="botao botao--primario" to={`/propostas/nova/${manifestacaoId}`}>
        Preencher proposta
        <FiArrowRight aria-hidden="true" />
      </Link>
    )
  }
  if (proposta.editavel) {
    return (
      <Link className="botao botao--primario" to={`/propostas/${proposta.id}`}>
        {proposta.status === 'PENDENTE_CORRECAO' ? 'Fazer ajustes' : 'Continuar preenchimento'}
        <FiArrowRight aria-hidden="true" />
      </Link>
    )
  }
  return (
    <Link className="botao botao--contorno" to={`/propostas/${proposta.id}`}>
      Ver proposta
    </Link>
  )
}

export function MinhasPropostasPage() {
  const manifestacoes = useQuery({
    queryKey: ['minhas-manifestacoes'],
    queryFn: listarMinhasManifestacoes,
  })
  const propostas = useQuery({ queryKey: ['minhas-propostas'], queryFn: listarMinhasPropostas })

  const carregando = manifestacoes.isPending || propostas.isPending
  const falhou = manifestacoes.isError || propostas.isError
  const pronto = manifestacoes.isSuccess && propostas.isSuccess

  return (
    <section aria-labelledby="propostas-titulo">
      <div className="pagina-cabecalho">
        <div>
          <h1 id="propostas-titulo" className="pagina-titulo">Minhas Propostas</h1>
          <p className="pagina-subtitulo">Acompanhe suas inscrições e preencha as propostas.</p>
        </div>
        <Link className="botao botao--primario" to="/nova-inscricao">
          <FiPlusSquare aria-hidden="true" />
          Nova inscrição
        </Link>
      </div>

      {carregando && !falhou && <p className="aviso" role="status">Carregando suas propostas…</p>}

      {falhou && (
        <p className="aviso aviso--erro" role="alert">
          Não foi possível carregar suas propostas. Tente novamente em instantes.
        </p>
      )}

      {pronto && manifestacoes.data.length === 0 && (
        <div className="vazio">
          <h2>Você ainda não tem propostas</h2>
          <p>Registre sua manifestação de interesse em um edital para começar.</p>
          <Link className="botao botao--primario" to="/nova-inscricao">Iniciar nova inscrição</Link>
        </div>
      )}

      {pronto && manifestacoes.data.length > 0 && (
        <ul className="lista-cards">
          {manifestacoes.data.map((manifestacao) => {
            const proposta = propostas.data.find((item) => item.manifestacaoId === manifestacao.id)
            return (
              <li key={manifestacao.id} className="card proposta-card">
                <div className="proposta-card__topo">
                  <h2>{proposta?.titulo ?? manifestacao.tituloProposta}</h2>
                  {proposta ? (
                    <EtiquetaDeStatus status={proposta.status} />
                  ) : (
                    <span className="etiqueta etiqueta--sucesso">
                      <FiCheckCircle aria-hidden="true" />
                      Manifestação registrada
                    </span>
                  )}
                </div>
                <dl className="dados">
                  <div>
                    <dt>Edital</dt>
                    <dd>
                      {manifestacao.edital
                        ? `${manifestacao.edital.numeroEdital} – ${manifestacao.edital.titulo}`
                        : '—'}
                    </dd>
                  </div>
                  <div>
                    <dt>Empreendedor</dt>
                    <dd>{manifestacao.nomeEmpreendedor}</dd>
                  </div>
                  <div>
                    <dt>Registrada em</dt>
                    <dd>{formatarData(manifestacao.criadoEm)}</dd>
                  </div>
                  {proposta?.submetidoEm && (
                    <div>
                      <dt>Proposta enviada em</dt>
                      <dd>{formatarData(proposta.submetidoEm)}</dd>
                    </div>
                  )}
                </dl>
                <p className="proposta-card__base">{manifestacao.baseTecnologica}</p>
                <div className="proposta-card__acoes">
                  <Acao manifestacaoId={manifestacao.id} proposta={proposta} />
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
