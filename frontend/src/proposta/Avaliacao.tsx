import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useId, useState } from 'react'
import { FiSave, FiSend } from 'react-icons/fi'
import {
  buscarAvaliacao,
  enviarAvaliacao,
  formatarDataHora,
  mensagensDeErro,
  salvarRascunhoDaAvaliacao,
  type AvaliacaoRegistrada,
  type FormularioDeAvaliacao,
  type Proposta,
} from './propostas'

const numero = (valor: number) =>
  valor.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const percentual = (peso: number) => `${Math.round(peso * 100)}%`
const pontuacaoDoCriterio = (
  rubrica: Rubrica,
  criterio: Rubrica['criterios'][number],
  nota: number,
) => rubrica.pontuacaoMaxima * criterio.peso * (nota / criterio.notaMaxima)

type Rubrica = FormularioDeAvaliacao['rubrica']

/** Tabela da rubrica: uma linha por critério, com a nota e a pontuação. */
function TabelaDaRubrica({
  rubrica,
  notaDe,
  total,
  campoDaNota,
  baseId,
}: {
  rubrica: Rubrica
  notaDe: (id: string) => number | null
  total: number | null
  /** Campo de nota de cada critério; ausente na leitura. */
  campoDaNota?: (criterio: Rubrica['criterios'][number]) => React.ReactNode
  baseId: string
}) {
  return (
    <div className="tabela-rolagem" role="region" aria-label="Rubrica de avaliação; deslize horizontalmente para ver todos os critérios" tabIndex={0}>
      <table className="tabela avaliacao__rubrica">
        <caption className="visualmente-oculto">Critérios da rubrica, com peso, nota e pontuação</caption>
        <thead>
          <tr>
            <th scope="col">Critério</th>
            <th scope="col">Peso</th>
            <th scope="col">Nota</th>
            <th scope="col">Pontuação</th>
          </tr>
        </thead>
        <tbody>
          {rubrica.criterios.map((criterio) => {
            const nota = notaDe(criterio.id)
            return (
              <tr key={criterio.id}>
                <th scope="row">
                  {criterio.nome}
                  <small id={`${baseId}-${criterio.id}-ajuda`}>{criterio.descricao}</small>
                </th>
                <td>{percentual(criterio.peso)}</td>
                <td>{campoDaNota ? campoDaNota(criterio) : nota}</td>
                <td>
                  {nota === null ? '—' : numero(pontuacaoDoCriterio(rubrica, criterio, nota))} / {numero(rubrica.pontuacaoMaxima * criterio.peso)}
                </td>
              </tr>
            )
          })}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" colSpan={3}>Pontuação total</th>
            <td>
              <strong>{total === null ? '—' : numero(total)} / {numero(rubrica.pontuacaoMaxima)}</strong>
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  )
}

/**
 * Formulário da avaliação: parte do rascunho salvo, se houver. "Salvar
 * rascunho" grava o que está na tela, mesmo incompleto; "Enviar avaliação"
 * exige tudo e é definitivo.
 */
function Formulario({
  proposta,
  rubrica,
  rascunho,
}: {
  proposta: Proposta
  rubrica: Rubrica
  rascunho: AvaliacaoRegistrada | null
}) {
  const queryClient = useQueryClient()
  const baseId = useId()
  const [notas, setNotas] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      Object.entries(rascunho?.notas ?? {}).flatMap(([id, nota]) => (nota === null ? [] : [[id, String(nota)]])),
    ),
  )
  const [parecer, setParecer] = useState(rascunho?.parecer ?? '')
  const [confirmando, setConfirmando] = useState(false)
  const [aviso, setAviso] = useState<{ tipo: 'sucesso' | 'erro'; textos: string[] } | null>(null)
  const [salvoEm, setSalvoEm] = useState(rascunho?.atualizadoEm ?? null)
  const chave = ['avaliacao', proposta.id]

  const notaDe = (id: string) => (notas[id] === undefined || notas[id] === '' ? null : Number(notas[id]))
  const criteriosPendentes = rubrica.criterios.filter(({ id }) => notaDe(id) === null)
  const preenchidas = criteriosPendentes.length === 0
  const total = preenchidas
    ? rubrica.criterios.reduce(
        (soma, criterio) => soma + pontuacaoDoCriterio(rubrica, criterio, notaDe(criterio.id) ?? 0),
        0,
      )
    : null
  const faltaParecer = parecer.trim() === ''
  const pronta = preenchidas && !faltaParecer
  const pendencias = [
    ...(!preenchidas ? [`Informe a nota de: ${criteriosPendentes.map(({ nome }) => nome).join(', ')}.`] : []),
    ...(faltaParecer ? ['Preencha o parecer descritivo.'] : []),
  ]
  /** Só os critérios com nota: os demais ficam em branco no rascunho. */
  const notasInformadas = () =>
    Object.fromEntries(rubrica.criterios.flatMap(({ id }) => (notaDe(id) === null ? [] : [[id, notaDe(id) as number]])))
  const atualizarListas = () => void queryClient.invalidateQueries({ queryKey: ['propostas-atribuidas'] })

  const salvamento = useMutation({
    mutationFn: () => salvarRascunhoDaAvaliacao(proposta.id, { notas: notasInformadas(), parecer: parecer.trim() || null }),
    onMutate: () => setAviso(null),
    // A confirmação só aparece depois da resposta de sucesso da API.
    onSuccess: (salvo) => {
      // A consulta em memória passa a refletir o que acabou de ser salvo.
      queryClient.setQueryData<FormularioDeAvaliacao>(chave, (atual) => (atual ? { ...atual, avaliacao: salvo } : atual))
      setSalvoEm(salvo.atualizadoEm)
      setAviso({ tipo: 'sucesso', textos: ['Rascunho salvo. Você pode continuar depois.'] })
      atualizarListas()
    },
    onError: (erro) =>
      setAviso({
        tipo: 'erro',
        textos: mensagensDeErro(erro, 'Não foi possível salvar o rascunho. O que você preencheu pode não ter sido gravado.'),
      }),
  })
  const envio = useMutation({
    mutationFn: () => enviarAvaliacao(proposta.id, { notas: notasInformadas(), parecer: parecer.trim() }),
    onMutate: () => setAviso(null),
    onSuccess: (finalizada) => {
      queryClient.setQueryData<FormularioDeAvaliacao>(chave, (atual) =>
        atual ? { ...atual, avaliacao: finalizada, podeAvaliar: false } : atual,
      )
      atualizarListas()
    },
    onError: (erro) => {
      setConfirmando(false)
      setAviso({ tipo: 'erro', textos: mensagensDeErro(erro, 'Não foi possível enviar a avaliação. Tente novamente.') })
    },
  })
  const ocupado = salvamento.isPending || envio.isPending
  const mudou = () => { setConfirmando(false); setAviso(null) }

  return (
    <>
      <p className="formulario__texto">
        <span className="etiqueta etiqueta--neutra">{salvoEm ? 'Rascunho' : 'Não iniciada'}</span>{' '}
        {salvoEm
          ? `Rascunho salvo em ${formatarDataHora(salvoEm)}. A avaliação ainda não foi enviada.`
          : 'Você pode salvar um rascunho e continuar depois; a avaliação só vale depois de enviada.'}
      </p>
      <p className="formulario__texto">
        Para enviar, escolha a nota de cada critério dentro dos limites informados e escreva o parecer.
      </p>

      <TabelaDaRubrica
        rubrica={rubrica}
        notaDe={notaDe}
        total={total}
        baseId={baseId}
        campoDaNota={(criterio) => (
          <select
            value={notas[criterio.id] ?? ''}
            onChange={(e) => { setNotas((atuais) => ({ ...atuais, [criterio.id]: e.target.value })); mudou() }}
            aria-label={`Nota de ${criterio.nome}`}
            aria-describedby={`${baseId}-${criterio.id}-ajuda`}
            aria-required="true"
          >
            <option value="">—</option>
            {Array.from({ length: criterio.notaMaxima - criterio.notaMinima + 1 }, (_, i) => criterio.notaMinima + i).map((valor) => (
              <option key={valor} value={valor}>{valor}</option>
            ))}
          </select>
        )}
      />

      <form className="formulario" onSubmit={(evento) => evento.preventDefault()} noValidate>
        <div className="form-field">
          <label htmlFor={`${baseId}-parecer`}>Parecer descritivo <span aria-hidden="true">*</span></label>
          <small id={`${baseId}-parecer-ajuda`}>
            Justifique as notas atribuídas. {parecer.length}/2000 caracteres.
          </small>
          <textarea
            id={`${baseId}-parecer`}
            value={parecer}
            onChange={(e) => { setParecer(e.target.value); mudou() }}
            rows={6}
            maxLength={2000}
            aria-required="true"
            aria-describedby={`${baseId}-parecer-ajuda`}
          />
        </div>

        {aviso && (
          <div className={aviso.tipo === 'erro' ? 'aviso aviso--erro' : 'aviso aviso--sucesso'} role={aviso.tipo === 'erro' ? 'alert' : 'status'}>
            {aviso.textos.length === 1 ? aviso.textos[0] : <ul>{aviso.textos.map((texto) => <li key={texto}>{texto}</li>)}</ul>}
          </div>
        )}
        {!pronta && (
          <p id={`${baseId}-pendencias-envio`} className="formulario__nota" role="status">
            {pendencias.join(' ')}
          </p>
        )}

        {confirmando ? (
          <>
            <p className="formulario__texto" role="status">
              <strong>Confirma o envio?</strong> Depois de enviada, a avaliação não pode mais ser alterada.
            </p>
            <div className="formulario__acoes">
              <button className="botao botao--contorno" type="button" disabled={ocupado} onClick={() => setConfirmando(false)}>
                Voltar
              </button>
              <button className="botao botao--primario" type="button" disabled={ocupado || !pronta} onClick={() => envio.mutate()}>
                <FiSend aria-hidden="true" />
                {envio.isPending ? 'Enviando…' : 'Confirmar envio'}
              </button>
            </div>
          </>
        ) : (
          <div className="formulario__acoes">
            <button className="botao botao--contorno" type="button" disabled={ocupado} onClick={() => salvamento.mutate()}>
              <FiSave aria-hidden="true" />
              {salvamento.isPending ? 'Salvando…' : 'Salvar rascunho'}
            </button>
            <button className="botao botao--primario" type="button" disabled={ocupado || !pronta}
              aria-describedby={!pronta ? `${baseId}-pendencias-envio` : undefined}
              onClick={() => setConfirmando(true)}>
              <FiSend aria-hidden="true" />
              Enviar avaliação
            </button>
          </div>
        )}
      </form>
    </>
  )
}

/**
 * Avaliação da proposta pelo avaliador designado (RF10, RF11, RF25): notas
 * por critério da rubrica e parecer descritivo. Os critérios vêm da API, e a
 * pontuação que vale é a calculada por ela.
 */
export function Avaliacao({ proposta }: { proposta: Proposta }) {
  const baseId = useId()
  const consulta = useQuery({
    queryKey: ['avaliacao', proposta.id],
    queryFn: () => buscarAvaliacao(proposta.id),
  })
  // Uma nova consulta que falha mantém os dados anteriores: o formulário não
  // pode sair da tela, porque as notas e o parecer digitados só existem nele.
  if (!consulta.data) return null

  const { rubrica, avaliacao, podeAvaliar } = consulta.data
  const enviada = avaliacao?.finalizada ? avaliacao : null
  return (
    <section id="avaliacao-proposta" tabIndex={-1} className="card avaliacao" aria-labelledby={`${baseId}-titulo`}>
      <h2 id={`${baseId}-titulo`}>Avaliação</h2>

      {enviada && (
        <>
          <p className="aviso aviso--sucesso" role="status">
            Avaliação enviada{enviada.avaliadoEm && ` em ${formatarDataHora(enviada.avaliadoEm)}`}. Ela não pode mais ser alterada.
          </p>
          <TabelaDaRubrica rubrica={rubrica} notaDe={(id) => enviada.notas[id] ?? null} total={enviada.pontuacaoTotal} baseId={baseId} />
          <dl className="dados dados--coluna">
            <div>
              <dt>Parecer descritivo</dt>
              <dd className="texto-longo">{enviada.parecer}</dd>
            </div>
          </dl>
        </>
      )}
      {!enviada && podeAvaliar && (
        <Formulario key={proposta.id} proposta={proposta} rubrica={rubrica} rascunho={avaliacao} />
      )}
      {!enviada && !podeAvaliar && (
        <p className="formulario__texto">Esta proposta não está em avaliação: não é possível registrar notas agora.</p>
      )}
    </section>
  )
}
