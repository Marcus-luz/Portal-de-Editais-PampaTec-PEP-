import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useId, useState } from 'react'
import { FiTrash2, FiUserPlus } from 'react-icons/fi'
import {
  buscarAvaliadoresDaProposta,
  designarAvaliador,
  formatarDataHora,
  listarAvaliadores,
  mensagensDeErro,
  removerAvaliador,
  type DesignacoesDaProposta,
  type Proposta,
  type SituacaoDaAvaliacao,
} from './propostas'

const ROTULO_DA_AVALIACAO: Record<SituacaoDaAvaliacao, string> = {
  NAO_INICIADA: 'Avaliação não iniciada',
  RASCUNHO: 'Avaliação em rascunho',
  FINALIZADA: 'Avaliação enviada',
}

/** Designação de avaliadores pelo gestor (RF08), para propostas em avaliação. */
export function Avaliadores({ proposta }: { proposta: Proposta }) {
  const queryClient = useQueryClient()
  const baseId = useId()
  const [escolhido, setEscolhido] = useState('')
  const [removendo, setRemovendo] = useState<string | null>(null)
  const [erros, setErros] = useState<string[]>([])

  const chave = ['avaliadores-da-proposta', proposta.id, proposta.status]
  const consulta = useQuery({ queryKey: chave, queryFn: () => buscarAvaliadoresDaProposta(proposta.id) })
  const editavel = consulta.data?.editavel ?? false
  const disponiveis = useQuery({ queryKey: ['avaliadores'], queryFn: listarAvaliadores, enabled: editavel })

  const aoTerminar = (dados: DesignacoesDaProposta) => {
    queryClient.setQueryData(chave, dados)
    // A banca mudou: a consolidação conta os avaliadores de novo.
    void queryClient.invalidateQueries({ queryKey: ['consolidacao', proposta.id] })
    setEscolhido('')
    setRemovendo(null)
  }
  const aoFalhar = (padrao: string) => (erro: unknown) => {
    setRemovendo(null)
    setErros(mensagensDeErro(erro, padrao))
    // A lista pode ter mudado em outra tela: mostra a situação atual.
    void queryClient.invalidateQueries({ queryKey: ['avaliadores-da-proposta', proposta.id] })
    void queryClient.invalidateQueries({ queryKey: ['proposta', proposta.id] })
  }
  const designacao = useMutation({
    mutationFn: () => designarAvaliador(proposta.id, escolhido),
    onMutate: () => setErros([]),
    onSuccess: aoTerminar,
    onError: aoFalhar('Não foi possível designar o avaliador. Tente novamente.'),
  })
  const remocao = useMutation({
    mutationFn: (usuarioId: string) => removerAvaliador(proposta.id, usuarioId),
    onMutate: () => setErros([]),
    onSuccess: aoTerminar,
    onError: aoFalhar('Não foi possível remover o avaliador. Tente novamente.'),
  })

  if (!consulta.isSuccess) return null
  const { avaliadores, minimo, maximo } = consulta.data
  // Proposta que não chegou à avaliação e não tem avaliadores: nada a mostrar.
  if (!editavel && avaliadores.length === 0) return null

  const designados = new Set(avaliadores.map((avaliador) => avaliador.usuarioId))
  const opcoes = (disponiveis.data ?? []).filter((avaliador) => !designados.has(avaliador.usuarioId))
  const completo = avaliadores.length >= maximo
  const ocupado = designacao.isPending || remocao.isPending

  return (
    <section id="designacao-avaliadores" tabIndex={-1} className="card avaliadores" aria-labelledby={`${baseId}-titulo`}>
      <h2 id={`${baseId}-titulo`}>Avaliadores</h2>
      <p className="formulario__texto">
        {avaliadores.length === 0
          ? 'Nenhum avaliador designado.'
          : `${avaliadores.length} de ${maximo} avaliadores designados.`}{' '}
        A decisão final exige de {minimo} a {maximo} avaliações.
      </p>

      {erros.length > 0 && (
        <div className="aviso aviso--erro" role="alert">
          {erros.length === 1 ? erros[0] : <ul>{erros.map((erro) => <li key={erro}>{erro}</li>)}</ul>}
        </div>
      )}

      {avaliadores.length > 0 && (
        <ul className="documentos" aria-label="Avaliadores designados">
          {avaliadores.map((avaliador) => (
            <li key={avaliador.usuarioId} className="documento">
              <div className="documento__info">
                <strong>{avaliador.nome}</strong>
                <span>
                  {avaliador.email} · designado em {formatarDataHora(avaliador.designadoEm)}
                  {avaliador.designadoPor && ` por ${avaliador.designadoPor}`}
                </span>
                <span>{ROTULO_DA_AVALIACAO[avaliador.avaliacao]}</span>
              </div>
              {editavel && avaliador.avaliacao !== 'FINALIZADA' && (
                <div className="documento__acoes">
                  {removendo === avaliador.usuarioId ? (
                    <>
                      <button className="botao botao--contorno" type="button" disabled={ocupado} onClick={() => setRemovendo(null)}>
                        Cancelar
                      </button>
                      <button
                        className="botao botao--primario"
                        type="button"
                        disabled={ocupado}
                        onClick={() => remocao.mutate(avaliador.usuarioId)}
                        aria-label={`Confirmar a remoção de ${avaliador.nome}`}
                      >
                        {remocao.isPending ? 'Removendo…' : 'Confirmar remoção'}
                      </button>
                    </>
                  ) : (
                    <button
                      className="botao botao--contorno"
                      type="button"
                      disabled={ocupado}
                      onClick={() => setRemovendo(avaliador.usuarioId)}
                      aria-label={`Remover ${avaliador.nome}`}
                    >
                      <FiTrash2 aria-hidden="true" />
                      Remover
                    </button>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {editavel && completo && (
        <p className="formulario__texto">A proposta já tem o número máximo de avaliadores.</p>
      )}
      {editavel && !completo && disponiveis.isSuccess && opcoes.length === 0 && (
        <p className="formulario__texto">
          Não há outros usuários com perfil de avaliador para designar.
        </p>
      )}
      {editavel && !completo && opcoes.length > 0 && (
        <form className="formulario avaliadores__novo" onSubmit={(evento) => evento.preventDefault()} noValidate>
          <div className="form-field">
            <label htmlFor={`${baseId}-avaliador`}>Designar avaliador</label>
            <select id={`${baseId}-avaliador`} value={escolhido} onChange={(e) => setEscolhido(e.target.value)}>
              <option value="">Selecione um avaliador</option>
              {opcoes.map((avaliador) => (
                <option key={avaliador.usuarioId} value={avaliador.usuarioId}>
                  {avaliador.nome}
                  {avaliador.areaExpertise ? ` — ${avaliador.areaExpertise}` : ''} ({avaliador.email})
                </option>
              ))}
            </select>
          </div>
          <button className="botao botao--primario" type="button" disabled={ocupado || escolhido === ''} onClick={() => designacao.mutate()}>
            <FiUserPlus aria-hidden="true" />
            {designacao.isPending ? 'Designando…' : 'Designar'}
          </button>
        </form>
      )}
    </section>
  )
}
