import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useId, useState } from 'react'
import { FiCheckCircle } from 'react-icons/fi'
import {
  buscarConsolidacao,
  formatarDataHora,
  mensagensDeErro,
  publicarResultado,
  registrarDecisao,
  type Proposta,
  type ResultadoDaDecisao,
  type SituacaoDaAvaliacao,
} from './propostas'

const ROTULO_DA_SITUACAO: Record<SituacaoDaAvaliacao, string> = {
  NAO_INICIADA: 'Não iniciada',
  RASCUNHO: 'Em rascunho',
  FINALIZADA: 'Finalizada',
}
const ROTULO_DA_DECISAO: Record<ResultadoDaDecisao, string> = {
  SELECIONADA: 'Selecionada',
  NAO_SELECIONADA: 'Não selecionada',
}

const numero = (valor: number) => valor.toLocaleString('pt-BR', { maximumFractionDigits: 2 })
const percentual = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 2 })

/**
 * Consolidação das avaliações da banca e registro da decisão pelo gestor
 * (RF12, RF13). As médias e a conferência dos mínimos vêm da API.
 */
export function Consolidacao({ proposta }: { proposta: Proposta }) {
  const queryClient = useQueryClient()
  const baseId = useId()
  const [decisao, setDecisao] = useState<ResultadoDaDecisao | ''>('')
  const [justificativa, setJustificativa] = useState('')
  const [confirmando, setConfirmando] = useState(false)
  const [confirmandoPublicacao, setConfirmandoPublicacao] = useState(false)
  const [erros, setErros] = useState<string[]>([])

  const consulta = useQuery({
    queryKey: ['consolidacao', proposta.id, proposta.status],
    queryFn: () => buscarConsolidacao(proposta.id),
  })

  const atualizarProposta = () =>
    Promise.all([
      ...['proposta', 'situacao', 'historico', 'consolidacao', 'avaliadores-da-proposta'].map((chave) =>
        queryClient.invalidateQueries({ queryKey: [chave, proposta.id] }),
      ),
      queryClient.invalidateQueries({ queryKey: ['painel-propostas'] }),
    ])

  const publicacao = useMutation({
    mutationFn: () => publicarResultado(proposta.id),
    onMutate: () => setErros([]),
    onSuccess: async () => {
      await atualizarProposta()
      setConfirmandoPublicacao(false)
    },
    onError: (erro) => setErros(mensagensDeErro(erro, 'Não foi possível publicar o resultado. Tente novamente.')),
  })

  const registro = useMutation({
    mutationFn: () =>
      registrarDecisao(proposta.id, {
        decisao: decisao as ResultadoDaDecisao,
        justificativa: justificativa.trim() || null,
      }),
    onMutate: () => setErros([]),
    // A decisão muda o status: tudo o que a tela mostra é consultado de novo.
    onSuccess: atualizarProposta,
    onError: (erro) => {
      setConfirmando(false)
      setErros(mensagensDeErro(erro, 'Não foi possível registrar a decisão. Tente novamente.'))
      // As avaliações ou o status podem ter mudado: mostra a situação atual.
      void queryClient.invalidateQueries({ queryKey: ['consolidacao', proposta.id] })
      void queryClient.invalidateQueries({ queryKey: ['proposta', proposta.id] })
    },
  })

  if (!consulta.isSuccess) return null
  const { rubrica, avaliadores, finalizadas, pendentes, consolidado, podeDecidir, impedimento } = consulta.data
  const minimoPercentual = consolidado && percentual.format(consolidado.minimoTotal / consolidado.pontuacaoMaxima)
  const registrada = consulta.data.decisao
  // Proposta que não chegou à avaliação: nada a consolidar.
  if (avaliadores.length === 0 && !registrada && proposta.status !== 'EM_AVALIACAO') return null

  const exigeJustificativa = decisao === 'NAO_SELECIONADA'
  const pronta = decisao !== '' && (!exigeJustificativa || justificativa.trim() !== '')
  const ocupado = registro.isPending

  return (
    <section id="consolidacao-avaliacoes" tabIndex={-1} className="card consolidacao" aria-labelledby={`${baseId}-titulo`}>
      <h2 id={`${baseId}-titulo`}>Consolidação das avaliações</h2>
      <p className="formulario__texto">
        {avaliadores.length === 0
          ? 'Nenhum avaliador designado.'
          : `${finalizadas} de ${avaliadores.length} ${avaliadores.length === 1 ? 'avaliação finalizada' : 'avaliações finalizadas'}.`}
        {pendentes > 0 && ` ${pendentes} ${pendentes === 1 ? 'pendente' : 'pendentes'}.`}{' '}
        A pontuação é a média de cada critério entre as avaliações finalizadas; rascunhos não entram.
      </p>

      {erros.length > 0 && (
        <div className="aviso aviso--erro" role="alert">
          {erros.length === 1 ? erros[0] : <ul>{erros.map((erro) => <li key={erro}>{erro}</li>)}</ul>}
        </div>
      )}

      {avaliadores.length > 0 && (
        <div className="tabela-rolagem" role="region" aria-label="Notas consolidadas; deslize horizontalmente para ver todos os critérios" tabIndex={0}>
          <table className="tabela consolidacao__tabela">
            <caption className="visualmente-oculto">Notas por avaliador e por critério</caption>
            <thead>
              <tr>
                <th scope="col">Avaliador</th>
                <th scope="col">Situação</th>
                {rubrica.criterios.map((criterio) => (
                  <th key={criterio.id} scope="col" className="consolidacao__nota">{criterio.nome}</th>
                ))}
                <th scope="col" className="consolidacao__nota">Total</th>
              </tr>
            </thead>
            <tbody>
              {avaliadores.map((avaliador) => (
                <tr key={avaliador.usuarioId}>
                  <th scope="row">{avaliador.nome}</th>
                  <td>
                    <span className={`etiqueta ${avaliador.situacao === 'FINALIZADA' ? '' : 'etiqueta--alerta'}`}>
                      {ROTULO_DA_SITUACAO[avaliador.situacao]}
                    </span>
                  </td>
                  {rubrica.criterios.map((criterio) => (
                    <td key={criterio.id} className="consolidacao__nota">
                      {avaliador.notas ? numero(avaliador.notas[criterio.id]) : '—'}
                    </td>
                  ))}
                  <td className="consolidacao__nota">
                    {avaliador.pontuacaoTotal === null ? '—' : numero(avaliador.pontuacaoTotal)}
                  </td>
                </tr>
              ))}
            </tbody>
            {consolidado && (
              <tfoot>
                <tr>
                  <th scope="row" colSpan={2}>Média consolidada</th>
                  {consolidado.criterios.map((criterio) => (
                    <td key={criterio.id} className={`consolidacao__nota ${criterio.atingeMinimo ? '' : 'consolidacao__abaixo'}`}>
                      <strong>{numero(criterio.media)}</strong>
                      {!criterio.atingeMinimo && <span className="visualmente-oculto"> (abaixo do mínimo)</span>}
                    </td>
                  ))}
                  <td className={`consolidacao__nota ${consolidado.atingeMinimoTotal ? '' : 'consolidacao__abaixo'}`}>
                    <strong>{numero(consolidado.pontuacaoTotal)}</strong>
                    {!consolidado.atingeMinimoTotal && <span className="visualmente-oculto"> (abaixo do mínimo)</span>}
                  </td>
                </tr>
                <tr>
                  <th scope="row" colSpan={2}>Mínimo exigido ({minimoPercentual})</th>
                  {consolidado.criterios.map((criterio) => (
                    <td key={criterio.id} className="consolidacao__nota">{numero(criterio.minimo)}</td>
                  ))}
                  <td className="consolidacao__nota">{numero(consolidado.minimoTotal)}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      )}

      {consolidado &&
        (consolidado.atendeMinimos ? (
          <p className="aviso aviso--sucesso">
            A proposta atinge a pontuação mínima: pelo menos {minimoPercentual} do total e de cada critério.
          </p>
        ) : (
          <div className="aviso aviso--alerta">
            A proposta não atinge a pontuação mínima e não pode ser selecionada. Abaixo de {minimoPercentual}:
            <ul>
              {!consolidado.atingeMinimoTotal && (
                <li>Pontuação total: {numero(consolidado.pontuacaoTotal)} de {numero(consolidado.pontuacaoMaxima)}</li>
              )}
              {consolidado.criterios.filter((criterio) => !criterio.atingeMinimo).map((criterio) => (
                <li key={criterio.id}>{criterio.nome}: {numero(criterio.media)} de {numero(criterio.notaMaxima)}</li>
              ))}
            </ul>
          </div>
        ))}

      {avaliadores.some((avaliador) => avaliador.parecer) && (
        <div>
          <h3 className="triagem__subtitulo">Pareceres</h3>
          <ul className="documentos" aria-label="Pareceres dos avaliadores">
            {avaliadores.filter((avaliador) => avaliador.parecer).map((avaliador) => (
              <li key={avaliador.usuarioId} className="documento">
                <div className="documento__info">
                  <strong>{avaliador.nome}</strong>
                  {avaliador.avaliadoEm && <span>Enviada em {formatarDataHora(avaliador.avaliadoEm)}</span>}
                  <p className="texto-longo">{avaliador.parecer}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {registrada && (
        <div className="aviso" role="status">
          <strong>Decisão registrada: {ROTULO_DA_DECISAO[registrada.resultado]}.</strong>
          <p>
            Pontuação consolidada {numero(registrada.pontuacaoTotal)}, com base em{' '}
            {registrada.avaliacoesUtilizadas.length} avaliações. Registrada
            {registrada.decididoPor && ` por ${registrada.decididoPor.nome}`} em {formatarDataHora(registrada.decididoEm)}.
          </p>
          {registrada.justificativa && <p className="texto-longo">Justificativa: {registrada.justificativa}</p>}
          {proposta.status === 'DECISAO_REGISTRADA' && (
            <>
              <p>O empreendedor só vê a decisão depois da publicação do resultado.</p>
              {confirmandoPublicacao ? (
                <div className="formulario__acoes">
                  <button className="botao botao--contorno" type="button" disabled={publicacao.isPending} onClick={() => setConfirmandoPublicacao(false)}>Cancelar publicação</button>
                  <button className="botao botao--primario" type="button" disabled={publicacao.isPending} onClick={() => publicacao.mutate()}>
                    {publicacao.isPending ? 'Publicando…' : 'Confirmar publicação'}
                  </button>
                </div>
              ) : (
                <button className="botao botao--primario" type="button" onClick={() => setConfirmandoPublicacao(true)}>Publicar resultado</button>
              )}
            </>
          )}
          {proposta.status === 'RESULTADO_PUBLICADO' && <p>Resultado disponível para o empreendedor.</p>}
        </div>
      )}

      {!registrada && proposta.status === 'EM_AVALIACAO' && impedimento && (
        <p className="aviso aviso--alerta" role="status">{impedimento}</p>
      )}

      {!registrada && podeDecidir && consolidado && (
        <form className="formulario" onSubmit={(evento) => evento.preventDefault()} noValidate>
          <fieldset className="opcoes opcoes--coluna">
            <legend>Decisão <span aria-hidden="true">*</span></legend>
            {(['SELECIONADA', 'NAO_SELECIONADA'] as const).map((valor) => {
              const bloqueada = valor === 'SELECIONADA' && !consolidado.atendeMinimos
              return (
                <label key={valor} className={bloqueada ? 'opcoes__bloqueada' : undefined}>
                  <input
                    type="radio"
                    name={`${baseId}-decisao`}
                    checked={decisao === valor}
                    disabled={bloqueada || ocupado}
                    onChange={() => { setDecisao(valor); setConfirmando(false) }}
                  />
                  <span>
                    <strong>{ROTULO_DA_DECISAO[valor]}</strong>
                    <small>
                      {bloqueada
                        ? 'Indisponível: a proposta não atinge a pontuação mínima.'
                        : valor === 'SELECIONADA'
                          ? 'A proposta atinge os mínimos e é selecionada. Não há limite de propostas selecionadas.'
                          : 'A proposta não é selecionada. Exige justificativa.'}
                    </small>
                  </span>
                </label>
              )
            })}
          </fieldset>

          <div className="form-field">
            <label htmlFor={`${baseId}-justificativa`}>
              {exigeJustificativa ? 'Justificativa' : 'Justificativa (opcional)'}
              {exigeJustificativa && <span aria-hidden="true"> *</span>}
            </label>
            <small id={`${baseId}-justificativa-ajuda`}>
              Fundamentação da decisão. Fica registrada com a decisão e não aparece para o empreendedor nesta etapa.
            </small>
            <textarea
              id={`${baseId}-justificativa`}
              value={justificativa}
              onChange={(e) => { setJustificativa(e.target.value); setConfirmando(false) }}
              rows={4}
              maxLength={5000}
              disabled={ocupado}
              aria-required={exigeJustificativa}
              aria-describedby={`${baseId}-justificativa-ajuda`}
            />
          </div>

          {confirmando && decisao !== '' ? (
            <>
              <p className="formulario__texto" role="status">
                <strong>Confirma a decisão “{ROTULO_DA_DECISAO[decisao]}”?</strong> Ela fica registrada em seu nome,
                encerra a avaliação e não pode ser alterada.
              </p>
              <div className="formulario__acoes">
                <button className="botao botao--contorno" type="button" disabled={ocupado} onClick={() => setConfirmando(false)}>
                  Voltar
                </button>
                <button className="botao botao--primario" type="button" disabled={ocupado || !pronta} onClick={() => registro.mutate()}>
                  <FiCheckCircle aria-hidden="true" />
                  {registro.isPending ? 'Registrando…' : 'Confirmar decisão'}
                </button>
              </div>
            </>
          ) : (
            <div className="formulario__acoes">
              <button className="botao botao--primario" type="button" disabled={ocupado || !pronta} onClick={() => setConfirmando(true)}>
                Registrar decisão
              </button>
            </div>
          )}
        </form>
      )}
    </section>
  )
}
