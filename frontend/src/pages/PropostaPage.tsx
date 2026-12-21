import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useId, useRef, useState, type ChangeEvent } from 'react'
import type { IconType } from 'react-icons'
import {
  FiAlertTriangle,
  FiArrowLeft,
  FiArrowRight,
  FiCheck,
  FiCheckCircle,
  FiClock,
  FiClipboard,
  FiDownload,
  FiEdit3,
  FiSave,
  FiSearch,
  FiSend,
  FiUpload,
  FiXCircle,
} from 'react-icons/fi'
import { Link, useLocation, useParams } from 'react-router-dom'
import type { AuthUser } from '../auth'
import { Avaliacao } from '../proposta/Avaliacao'
import { Avaliadores } from '../proposta/Avaliadores'
import { Consolidacao } from '../proposta/Consolidacao'
import { Triagem } from '../proposta/Triagem'
import {
  DESCRICAO_DO_STATUS,
  DESCRICAO_PARA_O_GESTOR,
  acessoNegado,
  FORMATOS_ACEITOS,
  ROTULO_DO_STATUS,
  TAMANHO_MAXIMO_BYTES,
  TIPOS_DE_DOCUMENTO,
  anexarDocumento,
  baixarDocumento,
  buscarFormulario,
  buscarHistorico,
  buscarPendencias,
  buscarProposta,
  buscarResultadoPublicado,
  buscarSituacao,
  dadosDoRascunho,
  formatarDataHora,
  formatarHora,
  formatarTamanho,
  mensagensDeErro,
  salvarAoSair,
  salvarRascunho,
  sessaoExpirou,
  SESSAO_EXPIRADA,
  semAcesso,
  submeterProposta,
  tomDoStatus,
  valoresDaProposta,
  type CampoDoFormulario,
  type DadosDoRascunho,
  type DocumentoDaProposta,
  type Proposta,
  type SecaoDoFormulario,
  type StatusProposta,
  type TipoDocumento,
} from '../proposta/propostas'

interface Aviso {
  tipo: 'sucesso' | 'erro'
  textos: string[]
}

const INTRODUCAO_DA_ETAPA: Record<string, string> = {
  contato: 'Identifique o projeto e as pessoas responsáveis pela proposta. Informe também um endereço de correspondência, se for relevante.',
  negocio: 'Apresente o problema que você quer resolver, o valor da solução, quem se beneficia e as atividades essenciais para entregar esse valor.',
  mercado: 'Mostre como você pretende chegar aos clientes e se relacionar com eles. Contextualize os concorrentes, parceiros e recursos necessários.',
  produto: 'Descreva como a solução funciona, em que estágio ela está e quais impactos ambientais a atividade pode gerar.',
  pessoas: 'Apresente a equipe e mostre como a formação, a experiência e as competências dos sócios ajudam a executar o projeto.',
  financeiro: 'Explique como o negócio pretende gerar receita e quais são os principais custos para começar e manter a operação.',
}

/** Ícone de cada status: a situação não depende só da cor (RNF-AC07). */
const ICONE_DO_STATUS: Record<StatusProposta, IconType> = {
  RASCUNHO: FiEdit3,
  SUBMETIDO: FiSend,
  EM_TRIAGEM: FiSearch,
  PENDENTE_CORRECAO: FiAlertTriangle,
  EM_AVALIACAO: FiClipboard,
  REPROVADO_TRIAGEM: FiXCircle,
  DECISAO_REGISTRADA: FiClock,
  RESULTADO_PUBLICADO: FiCheckCircle,
}

export function EtiquetaDeStatus({ status }: { status: StatusProposta }) {
  const Icone = ICONE_DO_STATUS[status]
  return (
    <span className={`etiqueta etiqueta--${tomDoStatus(status)}`}>
      <Icone aria-hidden='true' />
      {ROTULO_DO_STATUS[status]}
    </span>
  )
}

const TEXTO_DA_SITUACAO = { CONCLUIDA: 'concluída', ATUAL: 'etapa atual', PENDENTE: 'a fazer' } as const

/** Etapa e status atuais da proposta, lidos do controle de fluxo (RF03). */
function Situacao({ proposta, gestor }: { proposta: Proposta; gestor: boolean }) {
  const consulta = useQuery({
    queryKey: ['situacao', proposta.id, proposta.status],
    queryFn: () => buscarSituacao(proposta.id),
  })
  if (!consulta.isSuccess) return null

  const situacao = consulta.data
  const Icone = ICONE_DO_STATUS[situacao.status]
  return (
    <section className='card situacao' aria-labelledby='situacao-titulo'>
      <h2 id='situacao-titulo'>Situação da proposta</h2>
      <ol className='situacao__etapas'>
        {situacao.etapas.map((etapa, indice) => (
          <li
            key={etapa.id}
            className={`situacao__etapa situacao__etapa--${etapa.situacao.toLowerCase()}`}
            aria-current={etapa.situacao === 'ATUAL' ? 'step' : undefined}
          >
            <span className='situacao__marca' aria-hidden='true'>
              {etapa.situacao === 'CONCLUIDA' ? <FiCheck /> : indice + 1}
            </span>
            <span>
              <strong>{etapa.rotulo}</strong>
              <small>{TEXTO_DA_SITUACAO[etapa.situacao]}</small>
            </span>
          </li>
        ))}
      </ol>
      <div className={`situacao__status situacao__status--${tomDoStatus(situacao.status)}`}>
        <Icone aria-hidden='true' />
        <div>
          <strong>{ROTULO_DO_STATUS[situacao.status]}</strong>
          <p>{(gestor && DESCRICAO_PARA_O_GESTOR[situacao.status]) || DESCRICAO_DO_STATUS[situacao.status]}</p>
          {situacao.status === 'REPROVADO_TRIAGEM' && situacao.justificativa && (
            <p className='texto-longo'>Motivo: {situacao.justificativa}</p>
          )}
          <small>Atualizado em {formatarDataHora(situacao.atualizadoEm)}</small>
        </div>
      </div>
    </section>
  )
}

function ResultadoDaProposta({ id }: { id: string }) {
  const consulta = useQuery({
    queryKey: ['resultado-publicado', id],
    queryFn: () => buscarResultadoPublicado(id),
  })
  const resultado = consulta.data
  return (
    <section id="resultado-proposta" tabIndex={-1} className="card" aria-labelledby="resultado-titulo">
      <h2 id="resultado-titulo">Resultado da avaliação</h2>
      {consulta.isPending && <p role="status">Carregando resultado…</p>}
      {consulta.isError && <p className="aviso aviso--erro" role="alert">Não foi possível carregar o resultado.</p>}
      {resultado && (
        <dl className="dados dados--coluna">
          <div><dt>Decisão</dt><dd>{resultado.resultado === 'SELECIONADA' ? 'Selecionada' : 'Não selecionada'}</dd></div>
          <div><dt>Pontuação consolidada</dt><dd>{resultado.pontuacaoTotal.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} / 5</dd></div>
          {resultado.justificativa && <div><dt>Justificativa</dt><dd className="texto-longo">{resultado.justificativa}</dd></div>}
        </dl>
      )}
    </section>
  )
}

function CaixaDeAviso({ aviso }: { aviso: Aviso }) {
  return (
    <div className={aviso.tipo === 'erro' ? 'aviso aviso--erro' : 'aviso aviso--sucesso'} role={aviso.tipo === 'erro' ? 'alert' : 'status'}>
      {aviso.textos.length === 1 ? (
        aviso.textos[0]
      ) : (
        <>
          <strong>Para enviar a proposta, falta:</strong>
          <ul>
            {aviso.textos.map((texto) => <li key={texto}>{texto}</li>)}
          </ul>
        </>
      )}
    </div>
  )
}

/** Documentos da proposta: versão atual de cada tipo, download e envio. */
function Documentos({ proposta }: { proposta: Proposta }) {
  const queryClient = useQueryClient()
  const [aviso, setAviso] = useState<Aviso | null>(null)
  const [enviando, setEnviando] = useState<TipoDocumento | null>(null)

  async function enviar(tipo: TipoDocumento, evento: ChangeEvent<HTMLInputElement>) {
    const arquivo = evento.target.files?.[0]
    evento.target.value = ''
    if (!arquivo) return
    if (arquivo.size > TAMANHO_MAXIMO_BYTES) {
      setAviso({ tipo: 'erro', textos: ['O arquivo deve ter no máximo 10 MB.'] })
      return
    }

    setEnviando(tipo)
    setAviso(null)
    try {
      await anexarDocumento(proposta.id, tipo, arquivo)
      await queryClient.invalidateQueries({ queryKey: ['proposta', proposta.id] })
      setAviso({ tipo: 'sucesso', textos: [`Arquivo "${arquivo.name}" enviado.`] })
    } catch (erro) {
      setAviso({ tipo: 'erro', textos: mensagensDeErro(erro, 'Não foi possível enviar o arquivo. Tente novamente.') })
    } finally {
      setEnviando(null)
    }
  }

  async function baixar(documento: DocumentoDaProposta) {
    try {
      await baixarDocumento(proposta.id, documento)
    } catch {
      setAviso({ tipo: 'erro', textos: ['Não foi possível baixar o arquivo. Tente novamente.'] })
    }
  }

  return (
    <section className="card" aria-labelledby="documentos-titulo">
      <h2 id="documentos-titulo">Documentos</h2>
      {proposta.editavel && (
        <div className="etapa-orientacoes">
          <p className="formulario__texto">
            Anexe o plano de negócio e o documento pessoal. Confira os arquivos antes de confirmar o envio da proposta.
          </p>
          <p className="formulario__texto etapa-orientacoes__aviso">
            Envie arquivos em PDF, PNG ou JPEG, com até 10 MB cada.
          </p>
        </div>
      )}
      {aviso && <CaixaDeAviso aviso={aviso} />}

      <ul className="documentos">
        {TIPOS_DE_DOCUMENTO.map(({ tipo, rotulo, obrigatorio }) => {
          const atual = proposta.documentos.find((documento) => documento.tipoDocumento === tipo)
          if (!atual && !proposta.editavel) return null
          return (
            <li key={tipo} className="documento">
              <div className="documento__info">
                <strong>
                  {rotulo}
                  {obrigatorio && proposta.editavel && <span className="documento__obrigatorio"> (obrigatório)</span>}
                </strong>
                {atual ? (
                  <span>
                    {atual.nomeArquivo} · versão {atual.versao} · {formatarTamanho(atual.tamanhoBytes)} · enviado em{' '}
                    {formatarDataHora(atual.enviadoEm)}
                  </span>
                ) : (
                  <span>Nenhum arquivo enviado.</span>
                )}
              </div>
              <div className="documento__acoes">
                {atual && (
                  <button className="botao botao--contorno" type="button" onClick={() => baixar(atual)} aria-label={`Baixar ${rotulo}`}>
                    <FiDownload aria-hidden="true" />
                    Baixar
                  </button>
                )}
                {proposta.editavel && (
                  <label className={`botao botao--contorno${enviando ? ' botao--desativado' : ''}`}>
                    <FiUpload aria-hidden="true" />
                    {enviando === tipo ? 'Enviando…' : atual ? 'Substituir' : 'Enviar arquivo'}
                    <input
                      className="visualmente-oculto"
                      type="file"
                      accept={FORMATOS_ACEITOS}
                      disabled={enviando !== null}
                      aria-label={`${atual ? 'Substituir' : 'Enviar'} arquivo: ${rotulo}`}
                      onChange={(evento) => enviar(tipo, evento)}
                    />
                  </label>
                )}
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

const OUTRO = '__outro__'
const INTERVALO_DO_SALVAMENTO_MS = 60_000

function preenchido(valor: string | undefined): boolean {
  return Boolean(valor?.trim())
}

interface AtributosDoCampo {
  id: string
  'aria-required': boolean
  'aria-describedby': string | undefined
}

/** Lista de opções; com `aceitaOutro`, a opção "Outro" abre um texto livre. */
function Escolha({
  campo,
  valor,
  aoMudar,
  atributos,
}: {
  campo: CampoDoFormulario
  valor: string
  aoMudar: (valor: string) => void
  atributos: AtributosDoCampo
}) {
  const opcoes = campo.opcoes ?? []
  const [outro, setOutro] = useState(valor !== '' && !opcoes.some((opcao) => opcao.valor === valor))

  function escolher(escolhido: string) {
    setOutro(escolhido === OUTRO)
    aoMudar(escolhido === OUTRO ? '' : escolhido)
  }

  return (
    <>
      <select {...atributos} value={outro ? OUTRO : valor} onChange={(e) => escolher(e.target.value)}>
        <option value="">Selecione</option>
        {opcoes.map((opcao) => (
          <option key={opcao.valor} value={opcao.valor}>{opcao.rotulo}</option>
        ))}
        {campo.aceitaOutro && <option value={OUTRO}>Outro</option>}
      </select>
      {outro && (
        <input
          type="text"
          value={valor}
          onChange={(e) => aoMudar(e.target.value)}
          maxLength={campo.limite}
          placeholder="Qual?"
          aria-label={`${campo.rotulo}: qual?`}
        />
      )}
    </>
  )
}

/** Uma pergunta do plano de negócio, com o texto de ajuda do formulário. */
function Campo({
  campo,
  valor,
  aoMudar,
  baseId,
}: {
  campo: CampoDoFormulario
  valor: string
  aoMudar: (valor: string) => void
  baseId: string
}) {
  const id = `${baseId}-${campo.id}`
  const atributos: AtributosDoCampo = {
    id,
    'aria-required': campo.obrigatorio,
    'aria-describedby': campo.ajuda ? `${id}-ajuda` : undefined,
  }

  return (
    <div className="form-field">
      <label htmlFor={id}>
        {campo.rotulo}
        {campo.obrigatorio && <span aria-hidden="true"> *</span>}
      </label>
      {campo.ajuda && <small id={`${id}-ajuda`}>{campo.ajuda}</small>}
      {campo.tipo === 'escolha' ? (
        <Escolha campo={campo} valor={valor} aoMudar={aoMudar} atributos={atributos} />
      ) : campo.tipo === 'longo' ? (
        <textarea {...atributos} value={valor} onChange={(e) => aoMudar(e.target.value)} rows={5} maxLength={campo.limite} />
      ) : (
        <input {...atributos} type="text" value={valor} onChange={(e) => aoMudar(e.target.value)} maxLength={campo.limite} />
      )}
    </div>
  )
}

/**
 * Formulário do rascunho (ou da proposta devolvida para ajuste), em etapas:
 * uma por seção do plano de negócio e a última para os documentos e o envio.
 * O que foi digitado é salvo sozinho a cada 60 segundos.
 */
function Formulario({ proposta, secoes }: { proposta: Proposta; secoes: SecaoDoFormulario[] }) {
  const queryClient = useQueryClient()
  const baseId = useId()
  const [valores, setValores] = useState(() => valoresDaProposta(proposta))
  const [etapa, setEtapa] = useState(0)
  const [aviso, setAviso] = useState<Aviso | null>(null)
  const [confirmando, setConfirmando] = useState(false)
  const [notaDoSalvamento, setNotaDoSalvamento] = useState<string | null>(null)
  const conteudo = useRef<HTMLDivElement>(null)

  const dados = dadosDoRascunho(secoes, valores)
  const digitado = JSON.stringify(dados)
  // O temporizador e o aviso de saída leem o estado mais recente por aqui.
  const estado = useRef({ digitado, salvo: digitado, ocupado: false })

  const guardar = (atualizada: Proposta) => queryClient.setQueryData(['proposta', proposta.id], atualizada)
  async function salvar(texto: string): Promise<Proposta> {
    const salva = await salvarRascunho(proposta.id, JSON.parse(texto) as DadosDoRascunho)
    estado.current.salvo = texto
    guardar(salva)
    return salva
  }

  const salvamento = useMutation({
    mutationFn: () => salvar(digitado),
    onMutate: () => setAviso(null),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['minhas-propostas'] })
      setNotaDoSalvamento(null)
      setAviso({ tipo: 'sucesso', textos: ['Rascunho salvo. Você pode continuar depois.'] })
    },
    onError: (erro) =>
      setAviso({ tipo: 'erro', textos: mensagensDeErro(erro, 'Não foi possível salvar o rascunho. Tente novamente.') }),
  })

  // O envio salva o que está na tela antes de submeter.
  const envio = useMutation({
    mutationFn: async () => {
      await salvar(digitado)
      return submeterProposta(proposta.id)
    },
    onMutate: () => setAviso(null),
    onSuccess: (enviada) => {
      guardar(enviada)
      void queryClient.invalidateQueries({ queryKey: ['minhas-propostas'] })
      void queryClient.invalidateQueries({ queryKey: ['historico', proposta.id] })
    },
    onError: (erro) => {
      setConfirmando(false)
      // Com a sessão vencida, consultar de novo só falharia outra vez.
      if (!sessaoExpirou(erro)) {
        void queryClient.invalidateQueries({ queryKey: ['proposta', proposta.id] })
      }
      setAviso({ tipo: 'erro', textos: mensagensDeErro(erro, 'Não foi possível enviar a proposta. Tente novamente.') })
    },
  })

  const ocupado = salvamento.isPending || envio.isPending
  useEffect(() => {
    estado.current.digitado = digitado
    estado.current.ocupado = ocupado
  })

  // Salvamento automático: só quando há alteração ainda não salva.
  useEffect(() => {
    const temporizador = window.setInterval(() => {
      const { digitado: texto, salvo, ocupado: emUso } = estado.current
      if (emUso || texto === salvo || !(JSON.parse(texto) as DadosDoRascunho).titulo) return
      salvarRascunho(proposta.id, JSON.parse(texto) as DadosDoRascunho)
        .then((salva) => {
          estado.current.salvo = texto
          queryClient.setQueryData(['proposta', proposta.id], salva)
          setNotaDoSalvamento(`Rascunho salvo automaticamente às ${formatarHora(new Date())}.`)
        })
        .catch((erro: unknown) =>
          setNotaDoSalvamento(
            sessaoExpirou(erro)
              ? SESSAO_EXPIRADA
              : 'O salvamento automático falhou. Use "Salvar rascunho" para não perder o que digitou.',
          ),
        )
    }, INTERVALO_DO_SALVAMENTO_MS)
    return () => window.clearInterval(temporizador)
  }, [proposta.id, queryClient])

  // Ao sair para outra tela do portal, salva o que ainda não foi salvo.
  useEffect(() => {
    const situacao = estado.current
    return () => {
      const { digitado: texto, salvo } = situacao
      const corpo = JSON.parse(texto) as DadosDoRascunho
      if (texto !== salvo && corpo.titulo) salvarAoSair(proposta.id, corpo)
    }
  }, [proposta.id])

  // Avisa antes de fechar ou recarregar a página com alteração não salva.
  useEffect(() => {
    const avisar = (evento: BeforeUnloadEvent) => {
      if (estado.current.digitado !== estado.current.salvo) evento.preventDefault()
    }
    window.addEventListener('beforeunload', avisar)
    return () => window.removeEventListener('beforeunload', avisar)
  }, [])

  const temDocumento = (tipo: TipoDocumento) => proposta.documentos.some((documento) => documento.tipoDocumento === tipo)
  const documentosObrigatorios = TIPOS_DE_DOCUMENTO.filter((tipo) => tipo.obrigatorio)
  const camposObrigatorios = secoes.flatMap((secao) => secao.campos).filter((campo) => campo.obrigatorio)
  const total = camposObrigatorios.length + documentosObrigatorios.length
  const feitos =
    camposObrigatorios.filter((campo) => preenchido(valores[campo.id])).length +
    documentosObrigatorios.filter(({ tipo }) => temDocumento(tipo)).length

  const etapas = [
    ...secoes.map((secao) => ({
      titulo: secao.titulo,
      completa: secao.campos.every((campo) => !campo.obrigatorio || preenchido(valores[campo.id])),
    })),
    { titulo: 'Documentos e envio', completa: documentosObrigatorios.every(({ tipo }) => temDocumento(tipo)) },
  ]
  const secaoAtual = secoes[etapa]
  const ultimaEtapa = etapa === etapas.length - 1
  const semTitulo = !dados.titulo
  const reenvio = proposta.status === 'PENDENTE_CORRECAO'

  function irPara(nova: number) {
    setEtapa(nova)
    setConfirmando(false)
    setAviso(null)
    // Leva o foco (e a rolagem) para o início da etapa aberta.
    window.setTimeout(() => conteudo.current?.focus(), 0)
  }

  return (
    <>
      <nav className="card progresso" aria-label="Etapas do preenchimento">
        <div className="progresso__topo">
          <strong>{Math.round((feitos / total) * 100)}% dos itens obrigatórios preenchidos</strong>
          <span>{feitos} de {total}</span>
        </div>
        <progress max={total} value={feitos} aria-label="Itens obrigatórios preenchidos" />
        <ol className="etapas">
          {etapas.map(({ titulo, completa }, indice) => (
            <li key={titulo}>
              <button
                type="button"
                className={`etapa${indice === etapa ? ' etapa--atual' : ''}${completa ? ' etapa--completa' : ''}`}
                aria-current={indice === etapa ? 'step' : undefined}
                onClick={() => irPara(indice)}
              >
                <span className="etapa__numero" aria-hidden="true">{completa ? <FiCheck /> : indice + 1}</span>
                {titulo}
                {completa && <span className="visualmente-oculto"> (completa)</span>}
              </button>
            </li>
          ))}
        </ol>
      </nav>

      <div ref={conteudo} tabIndex={-1} className="etapa-conteudo">
        {secaoAtual ? (
          <form className="card formulario" onSubmit={(evento) => evento.preventDefault()} noValidate>
            <h2>{secaoAtual.titulo}</h2>
            <div className="etapa-orientacoes">
              {INTRODUCAO_DA_ETAPA[secaoAtual.id] && (
                <p className="formulario__texto">{INTRODUCAO_DA_ETAPA[secaoAtual.id]}</p>
              )}
              <p className="formulario__texto etapa-orientacoes__aviso">
                Os campos com * são obrigatórios para enviar a proposta. Você pode salvar o rascunho com campos em branco.
              </p>
            </div>
            {secaoAtual.campos.map((campo) => (
              <Campo
                key={campo.id}
                campo={campo}
                valor={valores[campo.id] ?? ''}
                aoMudar={(valor) => setValores((atuais) => ({ ...atuais, [campo.id]: valor }))}
                baseId={baseId}
              />
            ))}
          </form>
        ) : (
          <Documentos proposta={proposta} />
        )}
      </div>

      <div className="card formulario">
        {aviso && <CaixaDeAviso aviso={aviso} />}
        {notaDoSalvamento && <p className="formulario__texto formulario__nota" role="status">{notaDoSalvamento}</p>}
        {confirmando ? (
          <>
            <p className="formulario__texto" role="status">
              <strong>Confirma o envio?</strong> Depois de enviada, a proposta não pode mais ser alterada,
              a não ser que o PampaTec peça ajustes.
            </p>
            <div className="formulario__acoes">
              <button className="botao botao--contorno" type="button" disabled={ocupado} onClick={() => setConfirmando(false)}>
                Continuar editando
              </button>
              <button className="botao botao--primario" type="button" disabled={ocupado} onClick={() => envio.mutate()}>
                <FiSend aria-hidden="true" />
                {envio.isPending ? 'Enviando…' : 'Confirmar envio'}
              </button>
            </div>
          </>
        ) : (
          <div className="formulario__acoes">
            <button className="botao botao--contorno" type="button" disabled={etapa === 0} onClick={() => irPara(etapa - 1)}>
              <FiArrowLeft aria-hidden="true" />
              Anterior
            </button>
            <button className="botao botao--contorno" type="button" disabled={ocupado || semTitulo} onClick={() => salvamento.mutate()}>
              <FiSave aria-hidden="true" />
              {salvamento.isPending ? 'Salvando…' : 'Salvar rascunho'}
            </button>
            {ultimaEtapa ? (
              <button className="botao botao--primario" type="button" disabled={ocupado || semTitulo} onClick={() => setConfirmando(true)}>
                <FiSend aria-hidden="true" />
                {reenvio ? 'Reenviar proposta' : 'Enviar proposta'}
              </button>
            ) : (
              <button className="botao botao--primario" type="button" onClick={() => irPara(etapa + 1)}>
                Próxima
                <FiArrowRight aria-hidden="true" />
              </button>
            )}
          </div>
        )}
      </div>
    </>
  )
}

/** Proposta já enviada: somente leitura, com as respostas por seção. */
function Leitura({
  proposta,
  secoes,
  editavel,
}: {
  proposta: Proposta
  secoes: SecaoDoFormulario[]
  /** Falso para o gestor: ele nunca envia nem substitui documentos. */
  editavel: boolean
}) {
  const valores = valoresDaProposta(proposta)
  const exibir = (campo: CampoDoFormulario) => {
    const valor = valores[campo.id] ?? ''
    return campo.opcoes?.find((opcao) => opcao.valor === valor)?.rotulo ?? valor
  }

  return (
    <>
      {secoes.map((secao) => {
        // O nome do projeto já é o título da página; pergunta opcional sem resposta não aparece.
        const campos = secao.campos.filter(
          (campo) => campo.id !== 'titulo' && (campo.obrigatorio || preenchido(valores[campo.id])),
        )
        if (campos.length === 0) return null
        return (
          <section key={secao.id} className="card" aria-labelledby={`secao-${secao.id}`}>
            <h2 id={`secao-${secao.id}`}>{secao.titulo}</h2>
            <dl className="dados dados--coluna">
              {campos.map((campo) => (
                <div key={campo.id}>
                  <dt>{campo.rotulo}</dt>
                  <dd className="texto-longo">{exibir(campo) || '—'}</dd>
                </div>
              ))}
            </dl>
          </section>
        )
      })}
      <Documentos proposta={editavel ? proposta : { ...proposta, editavel: false }} />
    </>
  )
}

/** Linha do tempo; destaca o pedido de ajuste quando a proposta foi devolvida. */
function Historico({ proposta }: { proposta: Proposta }) {
  const consulta = useQuery({
    queryKey: ['historico', proposta.id],
    queryFn: () => buscarHistorico(proposta.id),
  })
  const aguardaCorrecao = proposta.status === 'PENDENTE_CORRECAO'
  const pendencias = useQuery({
    queryKey: ['pendencias', proposta.id],
    queryFn: () => buscarPendencias(proposta.id),
    enabled: aguardaCorrecao,
  })
  const abertas = (pendencias.data ?? []).filter((pendencia) => !pendencia.resolvidaEm)
  if (!consulta.isSuccess || consulta.data.length === 0) return null

  const eventos = consulta.data
  const pedidoDeAjuste =
    proposta.status === 'PENDENTE_CORRECAO'
      ? [...eventos].reverse().find((evento) => evento.statusNovo === 'PENDENTE_CORRECAO')
      : undefined

  return (
    <>
      {pedidoDeAjuste?.justificativa && (
        <div className="aviso aviso--alerta" role="status">
          <strong>O PampaTec pediu ajustes na proposta:</strong>
          <p className="texto-longo">{pedidoDeAjuste.justificativa}</p>
          {abertas.length > 0 && (
            <ul className="pendencias__lista" aria-label="O que corrigir">
              {abertas.map((pendencia) => (
                <li key={pendencia.id}>
                  <strong>{pendencia.item}:</strong> {pendencia.descricao}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <section className="card" aria-labelledby="historico-titulo">
        <h2 id="historico-titulo">Andamento</h2>
        <ol className="linha-do-tempo">
          {eventos.map((evento) => (
            <li key={`${evento.alteradoEm}-${evento.statusNovo}`}>
              <strong>{ROTULO_DO_STATUS[evento.statusNovo]}</strong>
              <span>
                {formatarDataHora(evento.alteradoEm)}
                {evento.alteradoPor && ` · ${evento.alteradoPor.nome}`}
              </span>
              {evento.justificativa && <p className="texto-longo">{evento.justificativa}</p>}
            </li>
          ))}
        </ol>
      </section>
    </>
  )
}

export function PropostaPage({ user }: { user: AuthUser }) {
  const gestor = user.role === 'GESTOR'
  // O avaliador só lê a proposta que lhe foi designada: dados e documentos.
  const avaliador = user.role === 'AVALIADOR'
  const { id = '' } = useParams()
  const { hash, key } = useLocation()
  const pagina = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!hash) return
    const observador = new MutationObserver(focarSecao)
    function focarSecao() {
      const secao = document.getElementById(hash.slice(1))
      if (!secao || !pagina.current?.contains(secao)) return
      secao.focus({ preventScroll: true })
      secao.scrollIntoView?.({ block: 'start' })
      observador.disconnect()
    }
    const conteudo = document.getElementById('conteudo-principal')
    if (conteudo) observador.observe(conteudo, { childList: true, subtree: true })
    focarSecao()
    return () => observador.disconnect()
  }, [hash, key])
  const consulta = useQuery({
    queryKey: ['proposta', id],
    queryFn: () => buscarProposta(id),
    retry: false,
  })
  // As perguntas não mudam durante o uso: uma consulta por sessão basta.
  const formulario = useQuery({
    queryKey: ['formulario-da-proposta'],
    queryFn: buscarFormulario,
    staleTime: Infinity,
  })

  if (avaliador && consulta.isError && acessoNegado(consulta.error)) {
    return (
      <p className="aviso aviso--erro" role="alert">
        Você não tem acesso a esta proposta: ela não está designada para a sua avaliação. Volte para{' '}
        <Link to="/avaliacoes">Propostas atribuídas</Link>.
      </p>
    )
  }
  // Com a proposta já em tela, uma consulta que falha (sessão vencida, queda
  // de conexão) não tira o formulário da frente: o que foi digitado só
  // existe ali. A tela de erro fica para quando não há o que mostrar.
  // Se a proposta deixou de ser acessível, os dados antigos também saem.
  if (
    (consulta.isError && (!consulta.data || semAcesso(consulta.error))) ||
    (formulario.isError && !formulario.data)
  ) {
    return (
      <p className="aviso aviso--erro" role="alert">
        Não foi possível abrir esta proposta. Volte para{' '}
        {gestor ? (
          <Link to="/propostas">Propostas</Link>
        ) : avaliador ? (
          <Link to="/avaliacoes">Propostas atribuídas</Link>
        ) : (
          <Link to="/minhas-propostas">Minhas Propostas</Link>
        )}.
      </p>
    )
  }
  if (consulta.isPending || formulario.isPending) {
    return <p className="aviso" role="status">Carregando a proposta…</p>
  }

  const proposta = consulta.data
  const secoes = formulario.data
  return (
    <section ref={pagina} className="pagina-proposta" aria-labelledby="proposta-titulo">
      <div className="pagina-cabecalho">
        <div>
          <h1 id="proposta-titulo" className="pagina-titulo">{proposta.titulo}</h1>
          <p className="pagina-subtitulo">
            {proposta.edital ? `Edital ${proposta.edital.numeroEdital} – ${proposta.edital.titulo}` : 'Proposta'}
          </p>
        </div>
        <EtiquetaDeStatus status={proposta.status} />
      </div>

      {consulta.isError && (
        <p className="aviso aviso--erro" role="alert">
          {sessaoExpirou(consulta.error)
            ? SESSAO_EXPIRADA
            : 'Não foi possível atualizar os dados desta proposta. O que está na tela foi mantido; tente de novo em instantes.'}
        </p>
      )}

      {proposta.status === 'SUBMETIDO' && !gestor && !avaliador && (
        <p className="aviso aviso--sucesso" role="status">
          Proposta enviada{proposta.submetidoEm && ` em ${formatarDataHora(proposta.submetidoEm)}`}. Agora ela
          segue para a triagem do PampaTec.
        </p>
      )}

      {/* Situação e andamento trazem dados da triagem: não vão para o avaliador. */}
      {proposta.status !== 'RASCUNHO' && !avaliador && <Situacao proposta={proposta} gestor={gestor} />}
      {user.role === 'EMPREENDEDOR' && proposta.status === 'RESULTADO_PUBLICADO' && <ResultadoDaProposta id={proposta.id} />}
      {proposta.status !== 'RASCUNHO' && !avaliador && <Historico proposta={proposta} />}
      {/* Só o empreendedor edita; o gestor e o avaliador leem a proposta. */}
      {proposta.editavel && !gestor && !avaliador ? (
        <Formulario key={proposta.id} proposta={proposta} secoes={secoes} />
      ) : (
        <Leitura proposta={proposta} secoes={secoes} editavel={!gestor && !avaliador} />
      )}
      {gestor && <Triagem key={proposta.id} proposta={proposta} secoes={secoes} />}
      {gestor && <Avaliadores key={`avaliadores-${proposta.id}`} proposta={proposta} />}
      {gestor && <Consolidacao key={`consolidacao-${proposta.id}`} proposta={proposta} />}
      {avaliador && <Avaliacao key={`avaliacao-${proposta.id}`} proposta={proposta} />}
    </section>
  )
}
