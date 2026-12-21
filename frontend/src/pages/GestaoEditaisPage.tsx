import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useRef, useState, type FormEvent } from 'react'
import { FiArrowLeft, FiCheck, FiEdit2, FiPlus, FiTrash2 } from 'react-icons/fi'
import { useSearchParams } from 'react-router-dom'
import { api } from '../api'
import { authErrorMessage } from '../auth'
import { ListaEditais } from '../manifestacao/ListaEditais'
import { TIPO_EDITAL, type Edital } from '../manifestacao/manifestacoes'
import { EditorDaRubrica, RUBRICA_PADRAO, type Rubrica } from './GestaoRubricaPage'

type EditalGerenciado = Edital & { ativo: boolean; rubrica: Rubrica }
type DadosEdital = Omit<EditalGerenciado, 'id'>

const CHAVE = ['gestao', 'editais']
const ROTA = '/gestao/editais'

function rubricaCopia(rubrica?: Rubrica): Rubrica {
  if (!rubrica) return { ...RUBRICA_PADRAO, criterios: RUBRICA_PADRAO.criterios.map((criterio) => ({ ...criterio })) }
  return { ...rubrica, criterios: rubrica.criterios.map((criterio) => ({ ...criterio })) }
}

function dataLocal(iso?: string | null): string {
  if (!iso) return ''
  const data = new Date(iso)
  return new Date(data.getTime() - data.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}

function dataParaApi(valor: string, anterior?: string | null): string | null {
  if (valor === dataLocal(anterior)) return anterior ?? null
  return valor ? new Date(valor).toISOString() : null
}

function mensagem(error: unknown): string {
  const texto = authErrorMessage(error)
  return texto.startsWith('Não foi possível entrar') ? 'Não foi possível concluir a operação.' : texto
}

export function GestaoEditaisPage() {
  const [edital, setEdital] = useState<EditalGerenciado | null>(null)
  const [modoEdicao, setModoEdicao] = useState(false)
  const [rubrica, setRubrica] = useState<Rubrica>(() => rubricaCopia())
  const tituloFormulario = useRef<HTMLHeadingElement>(null)
  const [confirmacao, setConfirmacao] = useState<EditalGerenciado | null>(null)
  const [aviso, setAviso] = useState('')
  const [erro, setErro] = useState('')
  const [parametros] = useSearchParams()
  const visualizando = parametros.has('visualizar')
  const cliente = useQueryClient()
  const consulta = useQuery({
    queryKey: CHAVE,
    queryFn: async () => (await api.get<EditalGerenciado[]>(ROTA)).data,
  })

  const pesoValido = rubrica.criterios.length > 0
    && Math.round(rubrica.criterios.reduce((total, criterio) => total + criterio.peso, 0) * 100) === 100

  const salvo = async (texto: string) => {
    setAviso(texto)
    setConfirmacao(null)
    setModoEdicao(false)
    setEdital(null)
    await Promise.all([
      cliente.invalidateQueries({ queryKey: CHAVE }),
      cliente.invalidateQueries({ queryKey: ['editais'] }),
      cliente.invalidateQueries({ queryKey: ['consolidacao'] }),
    ])
  }
  const alteracao = useMutation({
    mutationFn: async ({ id, dados }: { id?: string; dados: DadosEdital }) => {
      if (id) await api.put(`${ROTA}/${id}`, dados)
      else await api.post(ROTA, dados)
    },
    onSuccess: (_, { id }) => salvo(id ? 'Edital atualizado.' : 'Edital cadastrado.'),
    onError: (error) => setErro(mensagem(error)),
  })
  const exclusao = useMutation({
    mutationFn: async (id: string) => { await api.delete(`${ROTA}/${id}`) },
    onSuccess: () => salvo('Edital excluído.'),
    onError: (error) => setErro(mensagem(error)),
  })
  const ocupado = alteracao.isPending || exclusao.isPending

  function novoEdicao() {
    setErro('')
    setAviso('')
    setConfirmacao(null)
    setEdital(null)
    setRubrica(rubricaCopia())
    setModoEdicao(true)
    window.scrollTo({ top: 0, behavior: 'smooth' })
    window.setTimeout(() => tituloFormulario.current?.focus(), 0)
  }

  function editar(valor: EditalGerenciado) {
    setErro('')
    setAviso('')
    setConfirmacao(null)
    setEdital(valor)
    setRubrica(rubricaCopia(valor.rubrica))
    setModoEdicao(true)
    window.scrollTo({ top: 0, behavior: 'smooth' })
    window.setTimeout(() => tituloFormulario.current?.focus(), 0)
  }

  function voltar() {
    setModoEdicao(false)
    setEdital(null)
    setErro('')
  }

  function salvar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!pesoValido) {
      setErro('Configure os tópicos de avaliação e faça a soma dos pesos totalizar 100%.')
      return
    }
    const campos = new FormData(event.currentTarget)
    const texto = (nome: string) => String(campos.get(nome) ?? '').trim()
    setErro('')
    setAviso('')
    alteracao.mutate({
      id: edital?.id,
      dados: {
        numeroEdital: texto('numeroEdital'),
        ano: Number(texto('ano')),
        titulo: texto('titulo'),
        tipoEdital: texto('tipoEdital') as Edital['tipoEdital'],
        descricao: texto('descricao') || null,
        dataAbertura: dataParaApi(texto('dataAbertura'), edital?.dataAbertura),
        dataEncerramento: dataParaApi(texto('dataEncerramento'), edital?.dataEncerramento),
        ativo: campos.has('ativo'),
        rubrica,
      },
    })
  }

  return (
    <section className="pagina-editais gestao-editais" aria-labelledby="gestao-editais-titulo">
      <div className="pagina-cabecalho">
        <div>
          <div className="pagina-editais__titulo">
            <h1 id="gestao-editais-titulo" className="pagina-titulo">Editais</h1>
            {!modoEdicao && !visualizando && consulta.data && (
              <span className="etiqueta">
                {consulta.data.length} {consulta.data.length === 1 ? 'cadastrado' : 'cadastrados'}
              </span>
            )}
          </div>
        </div>
        {!modoEdicao && !visualizando && (
          <button type="button" className="botao botao--primario" onClick={novoEdicao}>
            <FiPlus aria-hidden="true" /> Novo edital
          </button>
        )}
      </div>

      {aviso && <p className="aviso aviso--sucesso" role="status">{aviso}</p>}
      {erro && <p className="aviso aviso--erro" role="alert">{erro}</p>}

      {modoEdicao ? (
        <form className="card gestao-edital-form" onSubmit={salvar} aria-labelledby="edital-form-titulo">
          <div className="gestao-edital-form__cabecalho">
            <button type="button" className="botao botao--contorno" disabled={ocupado} onClick={voltar}>
              <FiArrowLeft aria-hidden="true" /> Voltar aos editais
            </button>
            <h2 ref={tituloFormulario} tabIndex={-1} id="edital-form-titulo">{edital ? `Editar edital: ${edital.titulo}` : 'Cadastrar novo edital'}</h2>
          </div>

          <div className="gestao-edital-form__secao">
            <h3>Dados do edital</h3>
            <div className="gestao-editais__campos">
            <label className="form-field">Número
              <input name="numeroEdital" placeholder="001/2026" required maxLength={30} defaultValue={edital?.numeroEdital} />
            </label>
            <label className="form-field">Ano
              <input name="ano" type="number" min={1900} max={9999} required defaultValue={edital?.ano ?? new Date().getFullYear()} />
            </label>
            <label className="form-field gestao-editais__campo-largo">Título
              <input name="titulo" required maxLength={255} defaultValue={edital?.titulo} />
            </label>
            <label className="form-field">Modalidade
              <select name="tipoEdital" defaultValue={edital?.tipoEdital ?? 'INCUBACAO'}>
                {Object.entries(TIPO_EDITAL).map(([valor, rotulo]) => <option key={valor} value={valor}>{rotulo}</option>)}
              </select>
            </label>
            <label className="gestao-editais__ativo">
              <input name="ativo" type="checkbox" defaultChecked={edital?.ativo ?? false} /> Edital ativo
            </label>
            <label className="form-field gestao-editais__campo-largo">Descrição
              <textarea name="descricao" maxLength={10000} rows={3} defaultValue={edital?.descricao ?? ''} />
            </label>
            <label className="form-field">Data e hora de abertura
              <input name="dataAbertura" type="datetime-local" required={!edital} defaultValue={dataLocal(edital?.dataAbertura)} />
              {!edital && <small>Obrigatória para cadastrar um edital.</small>}
            </label>
            <label className="form-field">Data e hora de encerramento
              <input name="dataEncerramento" type="datetime-local" aria-describedby="edital-encerramento-ajuda" defaultValue={dataLocal(edital?.dataEncerramento)} />
              <small id="edital-encerramento-ajuda">Deixe em branco para fluxo contínuo.</small>
            </label>
            </div>
          </div>

          <EditorDaRubrica valor={rubrica} aoAlterar={setRubrica}>
            <button type="button" className="botao botao--contorno" disabled={ocupado} onClick={voltar}>Cancelar</button>
            <button type="submit" className="botao botao--primario" disabled={ocupado || !pesoValido}>
              <FiCheck aria-hidden="true" />
              {alteracao.isPending ? 'Salvando…' : edital ? 'Salvar edital e avaliação' : 'Criar edital'}
            </button>
          </EditorDaRubrica>
        </form>
      ) : (
        <section className="gestao-editais__lista" aria-label={visualizando ? 'Detalhes do edital' : 'Editais cadastrados'}>
          {consulta.isPending && <p className="aviso" role="status">Carregando editais…</p>}
          {consulta.isError && <p className="aviso aviso--erro" role="alert">Não foi possível carregar os editais.</p>}
          {consulta.isSuccess && (
            <ListaEditais
              editais={consulta.data}
              mostrarSituacao
              vazio={(
                <div className="vazio">
                  <h3>Nenhum edital cadastrado</h3>
                  <p>Comece criando o primeiro edital e configure sua avaliação.</p>
                </div>
              )}
              acoes={(item) => (
                <>
                  <button type="button" className="botao edital-card__editar" disabled={ocupado} onClick={() => editar(item)}><FiEdit2 aria-hidden="true" /> Editar</button>
                  <button type="button" className="botao edital-card__excluir" disabled={ocupado} onClick={() => { setErro(''); setConfirmacao(item) }}><FiTrash2 aria-hidden="true" /> Excluir</button>
                </>
              )}
              rodape={(item) => confirmacao?.id === item.id && (
                <div className="edital-card__confirmacao">
                  <p>Excluir este edital definitivamente?</p>
                  <div className="formulario__acoes">
                    <button type="button" className="botao botao--contorno" disabled={ocupado} onClick={() => setConfirmacao(null)}>Cancelar</button>
                    <button type="button" className="botao botao--primario" disabled={ocupado} onClick={() => { setErro(''); exclusao.mutate(item.id) }}>Confirmar exclusão</button>
                  </div>
                </div>
              )}
            />
          )}
        </section>
      )}
    </section>
  )
}
