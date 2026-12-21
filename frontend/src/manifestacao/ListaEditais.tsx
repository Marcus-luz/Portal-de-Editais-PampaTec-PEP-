import { useEffect, useRef, useState, type ReactNode } from 'react'
import { FiArrowLeft, FiCalendar, FiEye, FiFilter, FiSearch } from 'react-icons/fi'
import { Link, useSearchParams } from 'react-router-dom'
import { TIPO_EDITAL, formatarData, type Edital } from './manifestacoes'

type EditalDaLista = Edital & { ativo?: boolean }
const percentual = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 2 })

function normalizarBusca(texto: string) {
  return texto.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('pt-BR').trim()
}

function correspondeAoPeriodo(edital: EditalDaLista, periodo: string, agora: number) {
  if (periodo === 'todos') return true
  const encerrou = edital.dataEncerramento !== null && Date.parse(edital.dataEncerramento) < agora
  if (periodo === 'encerrados') return encerrou
  const abriu = edital.dataAbertura === null || Date.parse(edital.dataAbertura) <= agora
  return edital.ativo === true && abriu && !encerrou
}

function Modalidade({ edital, mostrarSituacao }: { edital: EditalDaLista; mostrarSituacao: boolean }) {
  return (
    <div className="edital-card__marcadores">
      {mostrarSituacao && (
        <span className={edital.ativo ? 'etiqueta' : 'etiqueta etiqueta--neutra'}>
          {edital.ativo ? 'Ativo' : 'Inativo'}
        </span>
      )}
      <span className="edital-card__modalidade">{TIPO_EDITAL[edital.tipoEdital]}</span>
    </div>
  )
}

function Periodo({ edital }: { edital: Edital }) {
  return (
    <dl className="dados edital-periodo">
      <div><dt><FiCalendar aria-hidden="true" />Abertura</dt><dd>{formatarData(edital.dataAbertura)}</dd></div>
      <div><dt><FiCalendar aria-hidden="true" />Encerramento</dt><dd>{formatarData(edital.dataEncerramento)}</dd></div>
    </dl>
  )
}

function DetalhesDoEdital({ edital, mostrarSituacao }: { edital: EditalDaLista; mostrarSituacao: boolean }) {
  const titulo = useRef<HTMLHeadingElement>(null)
  useEffect(() => { titulo.current?.focus() }, [edital.id])

  return (
    <article className="card edital-card edital-detalhes" aria-labelledby="edital-detalhes-titulo">
      <Link className="botao botao--contorno" to=".">
        <FiArrowLeft aria-hidden="true" /> Voltar aos editais
      </Link>
      <Modalidade edital={edital} mostrarSituacao={mostrarSituacao} />
      <h2 id="edital-detalhes-titulo" ref={titulo} tabIndex={-1}>{edital.titulo}</h2>
      <p className="edital-card__numero">Edital {edital.numeroEdital} · {edital.ano}</p>
      {edital.descricao && <p className="edital-detalhes__descricao">{edital.descricao}</p>}
      <Periodo edital={edital} />
      {edital.rubrica && (
        <section aria-labelledby="edital-detalhes-criterios">
          <h3 id="edital-detalhes-criterios">Critérios de avaliação</h3>
          <p>
            Nota mínima para aprovação:{' '}
            {(edital.rubrica.pontuacaoMinimaAprovacao ?? edital.rubrica.pontuacaoMaxima / 2).toLocaleString('pt-BR')}
            {' de '}{edital.rubrica.pontuacaoMaxima.toLocaleString('pt-BR')}.
          </p>
          <ul>
            {edital.rubrica.criterios.map((criterio) => (
              <li key={criterio.id}>
                <strong>{criterio.nome}</strong> · {percentual.format(criterio.peso)}
                <span> · Nota de {criterio.notaMinima} a {criterio.notaMaxima}</span>
                {criterio.descricao && <p>{criterio.descricao}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </article>
  )
}

export function ListaEditais<T extends EditalDaLista>({
  editais,
  vazio,
  mostrarSituacao = false,
  acoes,
  rodape,
}: {
  editais: readonly T[]
  vazio: ReactNode
  mostrarSituacao?: boolean
  acoes?: (edital: T) => ReactNode
  rodape?: (edital: T) => ReactNode
}) {
  const [parametros] = useSearchParams()
  const [busca, setBusca] = useState('')
  const [filtrosAbertos, setFiltrosAbertos] = useState(false)
  const [periodo, setPeriodo] = useState('todos')
  const [situacao, setSituacao] = useState('todos')
  const id = parametros.get('visualizar')
  if (id) {
    const edital = editais.find((item) => item.id === id)
    return edital ? <DetalhesDoEdital edital={edital} mostrarSituacao={mostrarSituacao} /> : (
      <div className="vazio">
        <h2>Edital indisponível</h2>
        <Link to=".">Voltar aos editais</Link>
      </div>
    )
  }
  const termo = normalizarBusca(busca)
  const agora = Date.now()
  const resultados = editais.filter((edital) => (
    normalizarBusca(edital.titulo).includes(termo)
    && (!mostrarSituacao || (
      correspondeAoPeriodo(edital, periodo, agora)
      && (situacao === 'todos' || edital.ativo === (situacao === 'ativos'))
    ))
  ))
  const Titulo = mostrarSituacao ? 'h3' : 'h2'
  return (
    <div className="edital-lista">
      <div className="edital-lista__barra">
        <label className="form-field">
          Buscar edital
          <span className="edital-lista__busca">
            <FiSearch aria-hidden="true" />
            <input type="search" placeholder="Digite o nome do edital" value={busca} onChange={(event) => setBusca(event.target.value)} />
          </span>
        </label>
        {mostrarSituacao && (
          <button
            type="button"
            className="botao botao--contorno"
            aria-expanded={filtrosAbertos}
            aria-controls="filtros-de-editais"
            onClick={() => setFiltrosAbertos((abertos) => !abertos)}
          >
            <FiFilter aria-hidden="true" /> Filtrar
          </button>
        )}
        {mostrarSituacao && (
          <div id="filtros-de-editais" className="edital-lista__filtros" hidden={!filtrosAbertos}>
            <label className="form-field">
              Período de inscrições
              <select value={periodo} onChange={(event) => setPeriodo(event.target.value)}>
                <option value="todos">Todos os períodos</option>
                <option value="abertos">Abertos</option>
                <option value="encerrados">Encerrados</option>
              </select>
            </label>
            <label className="form-field">
              Situação do edital
              <select value={situacao} onChange={(event) => setSituacao(event.target.value)}>
                <option value="todos">Todas as situações</option>
                <option value="ativos">Ativos</option>
                <option value="inativos">Inativos</option>
              </select>
            </label>
          </div>
        )}
      </div>
      {editais.length === 0 && vazio}
      {editais.length > 0 && resultados.length === 0 && (
        <p className="aviso" role="status">Nenhum edital encontrado.</p>
      )}
      {resultados.length > 0 && (
        <ul className="lista-cards edital-lista__cards">
          {resultados.map((edital) => (
            <li key={edital.id} className="card edital-card">
              <Modalidade edital={edital} mostrarSituacao={mostrarSituacao} />
              <Titulo>{edital.titulo}</Titulo>
              <p className="edital-card__numero">Edital {edital.numeroEdital} · {edital.ano}</p>
              {edital.descricao && <p className="edital-card__resumo">{edital.descricao}</p>}
              <Periodo edital={edital} />
              <div className="edital-card__acoes">
                <Link
                  className="botao botao--contorno"
                  to={{ search: new URLSearchParams({ visualizar: edital.id }).toString() }}
                  aria-label={`Visualizar edital: ${edital.titulo}`}
                >
                  <FiEye aria-hidden="true" /> Visualizar
                </Link>
                {acoes?.(edital)}
              </div>
              {rodape?.(edital)}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
