import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { FiCheck, FiPlus, FiSave, FiTrash2 } from 'react-icons/fi'
import { LuChartNoAxesColumnIncreasing, LuClipboardCheck, LuLayers, LuLeaf, LuLightbulb, LuTag, LuTarget, LuTrophy, LuUsers } from 'react-icons/lu'
import { api } from '../api'
import { authErrorMessage } from '../auth'

export interface Criterio {
  id: string
  nome: string
  descricao: string
  peso: number
  notaMinima: number
  notaMaxima: number
}

export interface Rubrica {
  id: string
  nome: string
  pontuacaoMaxima: number
  pontuacaoMinimaAprovacao?: number
  criterios: Criterio[]
}

const CHAVE = ['gestao', 'rubrica']
const ICONES_CRITERIOS = new Map([
  ['inovacao', LuLightbulb],
  ['modeloNegocio', LuLayers],
  ['equipe', LuUsers],
  ['impacto', LuLeaf],
  ['viabilidade', LuChartNoAxesColumnIncreasing],
])

function novoCriterio(indice: number): Criterio {
  return {
    id: `criterio-${Date.now()}-${indice}`,
    nome: '',
    descricao: '',
    peso: 0,
    notaMinima: 0,
    notaMaxima: 5,
  }
}

export const RUBRICA_PADRAO: Rubrica = {
    id: 'pampatec-mvp-v1',
    nome: 'Rubrica de avaliação do MVP',
    pontuacaoMaxima: 5,
    criterios: [
      { id: 'inovacao', nome: 'Inovação e Diferencial', descricao: 'Avalia o grau de inovação e o diferencial da solução proposta.', peso: 0.2, notaMinima: 0, notaMaxima: 5 },
      { id: 'modeloNegocio', nome: 'Modelo de Negócio', descricao: 'Avalia a clareza e a sustentabilidade do modelo de receita.', peso: 0.2, notaMinima: 0, notaMaxima: 5 },
      { id: 'equipe', nome: 'Equipe', descricao: 'Avalia as competências e a complementaridade da equipe.', peso: 0.2, notaMinima: 0, notaMaxima: 5 },
      { id: 'impacto', nome: 'Impacto e Sustentabilidade', descricao: 'Avalia o impacto socioambiental e a contribuição para o desenvolvimento.', peso: 0.2, notaMinima: 0, notaMaxima: 5 },
      { id: 'viabilidade', nome: 'Viabilidade de Mercado', descricao: 'Avalia o entendimento do mercado, dos clientes e dos concorrentes.', peso: 0.2, notaMinima: 0, notaMaxima: 5 },
    ],
}

export function EditorDaRubrica({
    valor,
    aoAlterar,
    children,
  }: {
    valor: Rubrica
    aoAlterar: (rubrica: Rubrica) => void
    children: ReactNode
  }) {
    const soma = valor.criterios.reduce((total, criterio) => total + (Number(criterio.peso) || 0), 0)
    const percentual = Math.round(soma * 100)

    function atualizar(indice: number, campo: keyof Criterio, conteudo: string | number) {
      aoAlterar({
        ...valor,
        criterios: valor.criterios.map((criterio, posicao) => posicao === indice ? { ...criterio, [campo]: conteudo } : criterio),
      })
}

    return (
      <section className="rubrica-editor" aria-labelledby="rubrica-titulo">
        <div className="rubrica-editor__cabecalho">
          <div className="rubrica-editor__titulo">
            <span className="rubrica-editor__icone" aria-hidden="true"><LuClipboardCheck /></span>
            <div>
              <h2 id="rubrica-titulo">Critérios de Avaliação</h2>
              <p>Configure os tópicos e pesos usados para avaliar este edital.</p>
            </div>
          </div>
          <span className={`rubrica-editor__status ${percentual === 100 ? 'rubrica-editor__status--ok' : ''}`}>
            {percentual === 100 && <span aria-hidden="true"><FiCheck /></span>}
            {percentual}% de 100%
          </span>
        </div>
        <div className="rubrica-editor__config">
          <div className="form-field">
            <label htmlFor="rubrica-nome">Nome da rubrica <span className="rubrica-editor__obrigatorio" aria-hidden="true">*</span></label>
            <div className="rubrica-editor__entrada">
              <LuTag aria-hidden="true" />
              <input id="rubrica-nome" value={valor.nome} onChange={(event) => aoAlterar({ ...valor, nome: event.target.value })} required maxLength={255} />
            </div>
          </div>
          <div className="form-field">
            <label htmlFor="rubrica-pontuacao-maxima">Pontuação máxima <span className="rubrica-editor__obrigatorio" aria-hidden="true">*</span></label>
            <div className="rubrica-editor__entrada">
              <LuTrophy aria-hidden="true" />
              <input id="rubrica-pontuacao-maxima" type="number" min={1} max={100} value={valor.pontuacaoMaxima} onChange={(event) => aoAlterar({ ...valor, pontuacaoMaxima: Number(event.target.value) })} required />
            </div>
          </div>
          <div className="form-field rubrica-editor__minimo">
            <label htmlFor="rubrica-minimo-aprovacao">Nota mínima para aprovação</label>
            <div className="rubrica-editor__entrada">
              <LuTarget aria-hidden="true" />
              <input
                id="rubrica-minimo-aprovacao"
                type="number"
                min={0}
                max={valor.pontuacaoMaxima}
                step={0.01}
                value={valor.pontuacaoMinimaAprovacao ?? ''}
                placeholder={(valor.pontuacaoMaxima / 2).toLocaleString('pt-BR')}
                aria-describedby="rubrica-minimo-aprovacao-ajuda"
                onChange={(event) => aoAlterar({
                  ...valor,
                  pontuacaoMinimaAprovacao: event.target.value === '' ? undefined : event.target.valueAsNumber,
                })}
              />
            </div>
          </div>
          <small id="rubrica-minimo-aprovacao-ajuda">Padrão: 50% da pontuação máxima. A mesma proporção vale para cada critério.</small>
        </div>
        <div className="rubrica-editor__lista">
          {valor.criterios.map((criterio, indice) => {
            const Icone = ICONES_CRITERIOS.get(criterio.id) ?? LuTag
            const rotuloRemover = `Remover ${criterio.nome || `critério ${indice + 1}`}`
            return (
              <fieldset className="rubrica-editor__criterio" key={criterio.id}>
                <legend>Critério {indice + 1}</legend>
                <label className="form-field">Nome
                  <span className="rubrica-editor__entrada">
                    <Icone aria-hidden="true" />
                    <input value={criterio.nome} onChange={(event) => atualizar(indice, 'nome', event.target.value)} required maxLength={255} />
                  </span>
                </label>
                <label className="form-field rubrica-editor__descricao">Descrição
                  <textarea value={criterio.descricao} onChange={(event) => atualizar(indice, 'descricao', event.target.value)} rows={2} maxLength={1000} />
                </label>
                <div className="rubrica-editor__avaliacao">
                  <label className="form-field">Nota mínima
                    <input type="number" min={0} value={criterio.notaMinima} onChange={(event) => atualizar(indice, 'notaMinima', Number(event.target.value))} required />
                  </label>
                  <label className="form-field">Nota máxima
                    <input type="number" min={1} max={valor.pontuacaoMaxima} value={criterio.notaMaxima} onChange={(event) => atualizar(indice, 'notaMaxima', Number(event.target.value))} required />
                  </label>
                  <label className="form-field">Peso
                    <span className="rubrica-editor__peso">
                      <input type="number" min={0} max={100} step={1} value={Math.round((Number(criterio.peso) || 0) * 100)} onChange={(event) => atualizar(indice, 'peso', Number(event.target.value) / 100)} required />
                      <span aria-hidden="true">%</span>
                    </span>
                  </label>
                </div>
                <button type="button" className="botao botao--contorno rubrica-editor__remover" aria-label={rotuloRemover} title={rotuloRemover} onClick={() => aoAlterar({ ...valor, criterios: valor.criterios.filter((_, posicao) => posicao !== indice) })}>
                  <FiTrash2 aria-hidden="true" />
                </button>
              </fieldset>
            )
          })}
        </div>
        <button type="button" className="botao botao--contorno rubrica-editor__adicionar" onClick={() => aoAlterar({ ...valor, criterios: [...valor.criterios, novoCriterio(valor.criterios.length)] })}>
          <FiPlus aria-hidden="true" /> Adicionar critério
        </button>
        {percentual !== 100 && <p className="aviso aviso--erro" role="status">A soma dos pesos precisa ser exatamente 100%.</p>}
        <div className="formulario__acoes rubrica-editor__rodape">{children}</div>
      </section>
    )
}

export function GestaoRubricaPage() {
  const cliente = useQueryClient()
  const consulta = useQuery({
    queryKey: CHAVE,
    queryFn: async () => (await api.get<Rubrica>('/gestao/rubrica')).data,
  })
  const [criterios, setCriterios] = useState<Criterio[] | null>(null)
  const [nome, setNome] = useState('')
  const [pontuacaoMaxima, setPontuacaoMaxima] = useState(5)
  const [aviso, setAviso] = useState('')
  const [erro, setErro] = useState('')

  const ativos = criterios ?? consulta.data?.criterios ?? []
  const soma = ativos.reduce((total, criterio) => total + (Number(criterio.peso) || 0), 0)
  const percentual = Math.round(soma * 100)

  const alterar = useMutation({
    mutationFn: async () => {
      await api.put('/gestao/rubrica', {
        nome: nome || consulta.data?.nome || '',
        pontuacaoMaxima,
        criterios: ativos,
      })
    },
    onSuccess: async () => {
      setErro('')
      setAviso('Rubrica atualizada. Novas avaliações usarão esta configuração.')
      await cliente.invalidateQueries({ queryKey: CHAVE })
    },
    onError: (error) => {
      setAviso('')
      setErro(authErrorMessage(error))
    },
  })

  useEffect(() => {
    if (!consulta.data) return
    setNome(consulta.data.nome)
    setPontuacaoMaxima(consulta.data.pontuacaoMaxima)
    setCriterios(consulta.data.criterios.map((criterio) => ({ ...criterio })))
  }, [consulta.data])

  function atualizar(indice: number, campo: keyof Criterio, valor: string | number) {
    setCriterios((atuais) => {
      const base = atuais ?? ativos.map((criterio) => ({ ...criterio }))
      return base.map((criterio, posicao) => posicao === indice ? { ...criterio, [campo]: valor } : criterio)
    })
  }

  function adicionar() {
    setCriterios([...(criterios ?? ativos.map((criterio) => ({ ...criterio }))), novoCriterio(ativos.length)])
  }

  function remover(indice: number) {
    setCriterios((criterios ?? ativos.map((criterio) => ({ ...criterio }))).filter((_, posicao) => posicao !== indice))
  }

  function salvar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setErro('')
    setAviso('')
    alterar.mutate()
  }

  if (consulta.isPending) return <p className="aviso" role="status">Carregando critérios…</p>
  if (consulta.isError) return <p className="aviso aviso--erro" role="alert">Não foi possível carregar a rubrica.</p>

  return (
    <section aria-labelledby="rubrica-titulo">
      <h2 id="rubrica-titulo">Configurar critérios de avaliação</h2>
      <p className="pagina-subtitulo">Defina os critérios, os limites das notas e o peso de cada tópico.</p>

      {aviso && <p className="aviso" role="status">{aviso}</p>}
      {erro && <p className="aviso aviso--erro" role="alert">{erro}</p>}

      <form className="card formulario" onSubmit={salvar}>
        <label className="form-field">
          Nome da rubrica
          <input value={nome} onChange={(event) => setNome(event.target.value)} required maxLength={255} />
        </label>
        <label className="form-field">
          Pontuação máxima
          <input
            type="number"
            min={1}
            max={100}
            value={pontuacaoMaxima}
            onChange={(event) => setPontuacaoMaxima(Number(event.target.value))}
            required
          />
        </label>

        <div className="tabela-rolagem" role="region" aria-label="Rubrica de avaliação; deslize horizontalmente para ver todos os critérios" tabIndex={0}>
          <table className="tabela">
            <thead>
              <tr>
                <th>Critério</th>
                <th>Descrição</th>
                <th>Nota mínima</th>
                <th>Nota máxima</th>
                <th>Peso (%)</th>
                <th><span className="visualmente-oculto">Ações</span></th>
              </tr>
            </thead>
            <tbody>
              {ativos.map((criterio, indice) => (
                <tr key={criterio.id}>
                  <td><input aria-label={`Nome do critério ${indice + 1}`} value={criterio.nome} onChange={(event) => atualizar(indice, 'nome', event.target.value)} required maxLength={255} /></td>
                  <td><textarea aria-label={`Descrição do critério ${indice + 1}`} value={criterio.descricao} onChange={(event) => atualizar(indice, 'descricao', event.target.value)} rows={2} maxLength={1000} /></td>
                  <td><input aria-label={`Nota mínima de ${criterio.nome}`} type="number" min={0} value={criterio.notaMinima} onChange={(event) => atualizar(indice, 'notaMinima', Number(event.target.value))} /></td>
                  <td><input aria-label={`Nota máxima de ${criterio.nome}`} type="number" min={1} max={pontuacaoMaxima} value={criterio.notaMaxima} onChange={(event) => atualizar(indice, 'notaMaxima', Number(event.target.value))} /></td>
                  <td><input aria-label={`Peso de ${criterio.nome}`} type="number" min={0} max={100} step={1} value={Math.round((Number(criterio.peso) || 0) * 100)} onChange={(event) => atualizar(indice, 'peso', Number(event.target.value) / 100)} /></td>
                  <td><button type="button" className="botao botao--contorno" aria-label={`Remover ${criterio.nome || 'critério'}`} onClick={() => remover(indice)}><FiTrash2 aria-hidden="true" /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <p className={percentual === 100 ? 'aviso' : 'aviso aviso--erro'} role="status">
          Soma dos pesos: <strong>{percentual}%</strong>{percentual !== 100 ? ' — ajuste os pesos para totalizar 100%.' : ' — configuração válida.'}
        </p>
        <div className="formulario__acoes">
          <button type="button" className="botao botao--contorno" onClick={adicionar}><FiPlus aria-hidden="true" /> Adicionar tópico</button>
          <button type="submit" className="botao botao--primario" disabled={alterar.isPending || percentual !== 100}>
            <FiSave aria-hidden="true" /> {alterar.isPending ? 'Salvando…' : 'Salvar rubrica'}
          </button>
        </div>
      </form>
    </section>
  )
}
