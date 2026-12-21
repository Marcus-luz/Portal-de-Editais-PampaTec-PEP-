import axios from 'axios'
import { api } from '../api'

export type StatusProposta =
  | 'RASCUNHO'
  | 'SUBMETIDO'
  | 'EM_TRIAGEM'
  | 'PENDENTE_CORRECAO'
  | 'EM_AVALIACAO'
  | 'REPROVADO_TRIAGEM'
  | 'DECISAO_REGISTRADA'
  | 'RESULTADO_PUBLICADO'

export type PotencialPoluidor = 'BAIXO' | 'MEDIO' | 'ALTO'
export type TipoDocumento = 'PLANO_DE_NEGOCIO' | 'DOCUMENTO_PESSOAL' | 'COMPROVANTE' | 'OUTRO'

export interface DocumentoDaProposta {
  id: string
  tipoDocumento: TipoDocumento
  versao: number
  nomeArquivo: string
  mimeType: string
  tamanhoBytes: number
  enviadoEm: string
}

export interface ResumoDaProposta {
  id: string
  manifestacaoId: string
  titulo: string
  status: StatusProposta
  editavel: boolean
  edital: { id: string; numeroEdital: string; titulo: string } | null
  criadoEm: string
  submetidoEm: string | null
  atualizadoEm: string
}

export interface Proposta extends ResumoDaProposta {
  resumoExecutivo: string | null
  potencialPoluidor: PotencialPoluidor | null
  /** Respostas das demais perguntas do formulário, pela chave da pergunta. */
  respostas: Record<string, string>
  documentos: DocumentoDaProposta[]
}

/** Pergunta do plano de negócio, como a API descreve em `/propostas/formulario`. */
export interface CampoDoFormulario {
  id: string
  rotulo: string
  ajuda?: string
  tipo: 'curto' | 'longo' | 'escolha'
  obrigatorio: boolean
  limite: number
  opcoes?: { valor: string; rotulo: string }[]
  aceitaOutro?: boolean
}

export interface SecaoDoFormulario {
  id: string
  titulo: string
  campos: CampoDoFormulario[]
}

/** Perguntas que a API guarda em campo próprio, fora de `respostas`. */
const CAMPOS_PROPRIOS = ['titulo', 'resumoExecutivo', 'potencialPoluidor']

/** Valor de cada pergunta como texto, para preencher o formulário. */
export function valoresDaProposta(proposta: Proposta): Record<string, string> {
  return {
    ...proposta.respostas,
    titulo: proposta.titulo,
    resumoExecutivo: proposta.resumoExecutivo ?? '',
    potencialPoluidor: proposta.potencialPoluidor ?? '',
  }
}

/** Monta o corpo do salvamento a partir do que está no formulário. */
export function dadosDoRascunho(
  secoes: SecaoDoFormulario[],
  valores: Record<string, string>,
): DadosDoRascunho {
  const texto = (id: string) => valores[id]?.trim() || null
  const respostas: Record<string, string | null> = {}
  for (const campo of secoes.flatMap((secao) => secao.campos)) {
    if (!CAMPOS_PROPRIOS.includes(campo.id)) respostas[campo.id] = texto(campo.id)
  }
  return {
    titulo: valores.titulo?.trim() ?? '',
    resumoExecutivo: texto('resumoExecutivo'),
    potencialPoluidor: texto('potencialPoluidor') as PotencialPoluidor | null,
    respostas,
  }
}

export interface CadastroDeEmpreendedor {
  cpfCnpj: string
  razaoSocial: string | null
  telefone: string | null
}

export interface EventoDoHistorico {
  statusAnterior: StatusProposta | null
  statusNovo: StatusProposta
  justificativa: string | null
  alteradoEm: string
  alteradoPor: { nome: string } | null
}

export interface DadosDoRascunho {
  titulo: string
  resumoExecutivo: string | null
  potencialPoluidor: PotencialPoluidor | null
  /** `null` apaga a resposta. */
  respostas: Record<string, string | null>
}

export type SituacaoDaEtapa = 'CONCLUIDA' | 'ATUAL' | 'PENDENTE'

/** Etapa e status atuais da proposta, como a API devolve em `/propostas/:id/status`. */
export interface SituacaoDaProposta {
  id: string
  titulo: string
  status: StatusProposta
  etapa: string
  etapas: { id: string; rotulo: string; situacao: SituacaoDaEtapa }[]
  justificativa: string | null
  atualizadoEm: string
}

/** O que cada status significa para o empreendedor. */
export const DESCRICAO_DO_STATUS: Record<StatusProposta, string> = {
  RASCUNHO: 'A proposta ainda não foi enviada. Complete o preenchimento e envie.',
  SUBMETIDO: 'Proposta recebida. Aguardando o início da triagem pelo PampaTec.',
  EM_TRIAGEM: 'O PampaTec está conferindo os dados e os documentos da proposta.',
  PENDENTE_CORRECAO: 'O PampaTec pediu correções. Ajuste o que foi apontado e reenvie a proposta.',
  EM_AVALIACAO: 'A proposta passou pela triagem e está com os avaliadores.',
  REPROVADO_TRIAGEM: 'A proposta não foi aprovada na triagem e não segue no processo.',
  DECISAO_REGISTRADA: 'A avaliação foi concluída. O resultado ainda não foi publicado.',
  RESULTADO_PUBLICADO: 'O resultado da proposta foi publicado.',
}

export const ROTULO_DO_STATUS: Record<StatusProposta, string> = {
  RASCUNHO: 'Rascunho',
  SUBMETIDO: 'Enviada',
  EM_TRIAGEM: 'Em triagem',
  PENDENTE_CORRECAO: 'Correção pendente',
  EM_AVALIACAO: 'Em avaliação',
  REPROVADO_TRIAGEM: 'Reprovada na triagem',
  DECISAO_REGISTRADA: 'Aguardando resultado',
  RESULTADO_PUBLICADO: 'Resultado publicado',
}

/** Tom da etiqueta de status (classe `etiqueta--<tom>`). */
export function tomDoStatus(status: StatusProposta): 'neutra' | 'alerta' | 'erro' | 'sucesso' {
  if (status === 'RASCUNHO') return 'neutra'
  if (status === 'PENDENTE_CORRECAO') return 'alerta'
  if (status === 'REPROVADO_TRIAGEM') return 'erro'
  return 'sucesso'
}

/** Documentos da proposta, na ordem em que aparecem na tela. */
export const TIPOS_DE_DOCUMENTO: { tipo: TipoDocumento; rotulo: string; obrigatorio: boolean }[] = [
  { tipo: 'PLANO_DE_NEGOCIO', rotulo: 'Plano de negócio', obrigatorio: true },
  { tipo: 'DOCUMENTO_PESSOAL', rotulo: 'Documento pessoal', obrigatorio: true },
  { tipo: 'COMPROVANTE', rotulo: 'Comprovante', obrigatorio: false },
  { tipo: 'OUTRO', rotulo: 'Outro documento', obrigatorio: false },
]

export const TAMANHO_MAXIMO_BYTES = 10 * 1024 * 1024
export const FORMATOS_ACEITOS = 'application/pdf,image/png,image/jpeg'

export async function buscarCadastroDeEmpreendedor(): Promise<CadastroDeEmpreendedor | null> {
  const { data } = await api.get<{ empreendedor: CadastroDeEmpreendedor | null }>('/empreendedores/eu')
  return data.empreendedor
}

export async function criarProposta(dados: {
  manifestacaoId: string
  cpfCnpj?: string
  razaoSocial?: string
  telefone?: string
}): Promise<Proposta> {
  const { data } = await api.post<Proposta>('/propostas', dados)
  return data
}

export async function listarMinhasPropostas(): Promise<ResumoDaProposta[]> {
  const { data } = await api.get<ResumoDaProposta[]>('/propostas/minhas')
  return data
}

export async function buscarFormulario(): Promise<SecaoDoFormulario[]> {
  const { data } = await api.get<SecaoDoFormulario[]>('/propostas/formulario')
  return data
}

/** Salvamentos disparados ao sair da tela e ainda em andamento, por proposta. */
const salvandoAoSair = new Map<string, Promise<void>>()

/**
 * Salva o rascunho quando o usuário sai da tela. Não avisa de erro (a tela
 * já foi fechada); `buscarProposta` espera este salvamento terminar para
 * que quem volta logo em seguida encontre o texto que acabou de digitar.
 */
export function salvarAoSair(id: string, dados: DadosDoRascunho): void {
  const salvamento = salvarRascunho(id, dados)
    .then(
      () => undefined,
      () => undefined,
    )
    .finally(() => {
      if (salvandoAoSair.get(id) === salvamento) salvandoAoSair.delete(id)
    })
  salvandoAoSair.set(id, salvamento)
}

export async function buscarProposta(id: string): Promise<Proposta> {
  await salvandoAoSair.get(id)
  const { data } = await api.get<Proposta>(`/propostas/${id}`)
  return data
}

export async function salvarRascunho(id: string, dados: DadosDoRascunho): Promise<Proposta> {
  const { data } = await api.patch<Proposta>(`/propostas/${id}`, dados)
  return data
}

export async function submeterProposta(id: string): Promise<Proposta> {
  const { data } = await api.post<Proposta>(`/propostas/${id}/submissao`)
  return data
}

export async function anexarDocumento(
  id: string,
  tipoDocumento: TipoDocumento,
  arquivo: File,
): Promise<DocumentoDaProposta> {
  const corpo = new FormData()
  corpo.append('tipoDocumento', tipoDocumento)
  corpo.append('arquivo', arquivo)
  const { data } = await api.post<DocumentoDaProposta>(`/propostas/${id}/documentos`, corpo)
  return data
}

/** Baixa o arquivo com a sessão do usuário e o entrega ao navegador. */
export async function baixarDocumento(id: string, documento: DocumentoDaProposta): Promise<void> {
  const { data } = await api.get<Blob>(`/propostas/${id}/documentos/${documento.id}`, {
    responseType: 'blob',
  })
  const url = URL.createObjectURL(data)
  const link = document.createElement('a')
  link.href = url
  link.download = documento.nomeArquivo
  link.click()
  URL.revokeObjectURL(url)
}

/** Linha do painel do gestor. */
export interface PropostaNoPainel {
  id: string
  titulo: string
  empreendedor: string
  edital: { id: string; numeroEdital: string; titulo: string } | null
  etapa: { id: string; rotulo: string }
  status: StatusProposta
  submetidoEm: string | null
  atualizadoEm: string
}

export interface PaginaDePropostas {
  itens: PropostaNoPainel[]
  total: number
  pagina: number
  porPagina: number
}

export async function listarPropostasDoPainel(pagina: number, porPagina: number): Promise<PaginaDePropostas> {
  const { data } = await api.get<PaginaDePropostas>('/propostas', { params: { pagina, porPagina } })
  return data
}

export type DecisaoDaTriagem = 'APROVADA' | 'AJUSTE_SOLICITADO' | 'REPROVADA'

/** Item que o empreendedor precisa corrigir: um campo ou um documento. */
export interface Pendencia {
  id: string
  campo: string | null
  tipoDocumento: TipoDocumento | null
  /** Nome do campo ou do documento, como a API descreve. */
  item: string
  descricao: string
  criadaEm: string
  /** Nulo até o gestor conferir a correção, na triagem seguinte. */
  resolvidaEm: string | null
}

/** Pendência enviada no registro da triagem. */
export type PendenciaDaTriagem =
  | { campo: string; descricao: string }
  | { tipoDocumento: TipoDocumento; descricao: string }

export interface TriagemRegistrada {
  id: string
  decisao: DecisaoDaTriagem
  elegivelBaseTecnologica: boolean
  justificativa: string | null
  realizadaEm: string
  gestor: { id: string; nome: string } | null
  pendencias: Pendencia[]
}

/** Linha do checklist documental da triagem. */
export interface ExigenciaDocumental {
  tipoDocumento: TipoDocumento
  rotulo: string
  obrigatorio: boolean
  atendida: boolean
  documento: { id: string; nomeArquivo: string; versao: number; enviadoEm: string } | null
  comPendencia: boolean
}

export interface TriagensDaProposta {
  baseTecnologica: string | null
  exigencias: ExigenciaDocumental[]
  triagens: TriagemRegistrada[]
}

/** Pendências da proposta, das mais recentes para as mais antigas. */
export async function buscarPendencias(id: string): Promise<Pendencia[]> {
  const { data } = await api.get<Pendencia[]>(`/propostas/${id}/pendencias`)
  return data
}

export async function buscarTriagem(id: string): Promise<TriagensDaProposta> {
  const { data } = await api.get<TriagensDaProposta>(`/propostas/${id}/triagem`)
  return data
}

export async function iniciarTriagem(id: string): Promise<void> {
  await api.post(`/propostas/${id}/triagem/inicio`)
}

export async function registrarTriagem(
  id: string,
  dados: {
    decisao: DecisaoDaTriagem
    elegivelBaseTecnologica: boolean
    justificativa: string | null
    pendencias?: PendenciaDaTriagem[]
  },
): Promise<TriagemRegistrada> {
  const { data } = await api.post<TriagemRegistrada>(`/propostas/${id}/triagem`, dados)
  return data
}

/** Usuário com perfil de avaliador que pode ser designado. */
export interface AvaliadorDisponivel {
  usuarioId: string
  nome: string
  email: string
  instituicao: string | null
  areaExpertise: string | null
}

export type SituacaoDaAvaliacao = 'NAO_INICIADA' | 'RASCUNHO' | 'FINALIZADA'

export interface AvaliadorDesignado {
  usuarioId: string
  nome: string
  email: string
  designadoEm: string
  designadoPor: string | null
  avaliacao: SituacaoDaAvaliacao
}

export interface DesignacoesDaProposta {
  editavel: boolean
  minimo: number
  maximo: number
  avaliadores: AvaliadorDesignado[]
}

/** Proposta designada ao avaliador da sessão. */
export interface PropostaAtribuida {
  id: string
  titulo: string
  edital: { id: string; numeroEdital: string; titulo: string } | null
  etapa: { id: string; rotulo: string }
  status: StatusProposta
  designadoEm: string
  avaliacao: SituacaoDaAvaliacao
}

export async function listarPropostasAtribuidas(): Promise<PropostaAtribuida[]> {
  const { data } = await api.get<PropostaAtribuida[]>('/avaliador/propostas')
  return data
}

/** Critério da rubrica de avaliação, como a API descreve. */
export interface CriterioDaRubrica {
  id: string
  nome: string
  descricao: string
  /** Fração da pontuação total. */
  peso: number
  notaMinima: number
  notaMaxima: number
}

export interface AvaliacaoRegistrada {
  id: string
  rubricaId: string
  notas: Record<string, number | null>
  pontuacaoTotal: number | null
  parecer: string | null
  finalizada: boolean
  avaliadoEm: string | null
  atualizadoEm: string
}

export interface FormularioDeAvaliacao {
  rubrica: { id: string; nome: string; pontuacaoMaxima: number; criterios: CriterioDaRubrica[] }
  avaliacao: AvaliacaoRegistrada | null
  podeAvaliar: boolean
}

export async function buscarAvaliacao(id: string): Promise<FormularioDeAvaliacao> {
  const { data } = await api.get<FormularioDeAvaliacao>(`/propostas/${id}/avaliacao`)
  return data
}

/** Salva o que está preenchido, mesmo incompleto; não finaliza a avaliação. */
export async function salvarRascunhoDaAvaliacao(
  id: string,
  dados: { notas: Record<string, number>; parecer: string | null },
): Promise<AvaliacaoRegistrada> {
  const { data } = await api.put<AvaliacaoRegistrada>(`/propostas/${id}/avaliacao`, dados)
  return data
}

export async function enviarAvaliacao(
  id: string,
  dados: { notas: Record<string, number>; parecer: string },
): Promise<AvaliacaoRegistrada> {
  const { data } = await api.post<AvaliacaoRegistrada>(`/propostas/${id}/avaliacao`, dados)
  return data
}

/** A proposta não existe mais ou deixou de ser acessível a este usuário. */
export function semAcesso(erro: unknown): boolean {
  return axios.isAxiosError(erro) && [403, 404].includes(erro.response?.status ?? 0)
}

/** A API recusou por falta de permissão (por exemplo, sem designação). */
export function acessoNegado(erro: unknown): boolean {
  return axios.isAxiosError(erro) && erro.response?.status === 403
}

export async function listarAvaliadores(): Promise<AvaliadorDisponivel[]> {
  const { data } = await api.get<AvaliadorDisponivel[]>('/avaliadores')
  return data
}

export async function buscarAvaliadoresDaProposta(id: string): Promise<DesignacoesDaProposta> {
  const { data } = await api.get<DesignacoesDaProposta>(`/propostas/${id}/avaliadores`)
  return data
}

export async function designarAvaliador(id: string, usuarioId: string): Promise<DesignacoesDaProposta> {
  const { data } = await api.post<DesignacoesDaProposta>(`/propostas/${id}/avaliadores`, { usuarioId })
  return data
}

export async function removerAvaliador(id: string, usuarioId: string): Promise<DesignacoesDaProposta> {
  const { data } = await api.delete<DesignacoesDaProposta>(`/propostas/${id}/avaliadores/${usuarioId}`)
  return data
}

export type ResultadoDaDecisao = 'SELECIONADA' | 'NAO_SELECIONADA'

/** Um avaliador da banca; notas e parecer só existem depois de finalizada. */
export interface AvaliacaoDaBanca {
  usuarioId: string
  nome: string
  situacao: SituacaoDaAvaliacao
  notas: Record<string, number> | null
  pontuacaoTotal: number | null
  parecer: string | null
  avaliadoEm: string | null
}

export interface CriterioConsolidado {
  id: string
  nome: string
  media: number
  notaMaxima: number
  minimo: number
  atingeMinimo: boolean
}

export interface DecisaoRegistrada {
  resultado: ResultadoDaDecisao
  justificativa: string | null
  pontuacaoTotal: number
  mediasPorCriterio: Record<string, number>
  atendeMinimos: boolean
  avaliacoesUtilizadas: string[]
  decididoPor: { id: string; nome: string } | null
  decididoEm: string
}

/** Avaliações da banca, médias e conferência dos mínimos, como a API calcula. */
export interface ConsolidacaoDaProposta {
  rubrica: FormularioDeAvaliacao['rubrica']
  minimoDeAvaliacoes: number
  maximoDeAvaliacoes: number
  avaliadores: AvaliacaoDaBanca[]
  finalizadas: number
  pendentes: number
  consolidado: {
    criterios: CriterioConsolidado[]
    pontuacaoTotal: number
    pontuacaoMaxima: number
    minimoTotal: number
    atingeMinimoTotal: boolean
    atendeMinimos: boolean
  } | null
  podeDecidir: boolean
  impedimento: string | null
  decisao: DecisaoRegistrada | null
}

export async function buscarConsolidacao(id: string): Promise<ConsolidacaoDaProposta> {
  const { data } = await api.get<ConsolidacaoDaProposta>(`/propostas/${id}/consolidacao`)
  return data
}

export async function registrarDecisao(
  id: string,
  dados: { decisao: ResultadoDaDecisao; justificativa: string | null },
): Promise<DecisaoRegistrada> {
  const { data } = await api.post<DecisaoRegistrada>(`/propostas/${id}/decisao`, dados)
  return data
}

export type ResultadoPublicado = Pick<DecisaoRegistrada, 'resultado' | 'justificativa' | 'pontuacaoTotal'>

export async function publicarResultado(id: string): Promise<void> {
  await api.post(`/propostas/${id}/resultado/publicacao`)
}

export async function buscarResultadoPublicado(id: string): Promise<ResultadoPublicado> {
  const { data } = await api.get<ResultadoPublicado>(`/propostas/${id}/resultado`)
  return data
}

/** O que cada status significa para o gestor, quando difere do texto do empreendedor. */
export const DESCRICAO_PARA_O_GESTOR: Partial<Record<StatusProposta, string>> = {
  SUBMETIDO: 'Proposta recebida. Aguardando o início da triagem.',
  EM_TRIAGEM: 'Em conferência de dados e documentos.',
  PENDENTE_CORRECAO: 'Aguardando o empreendedor corrigir e reenviar a proposta.',
  DECISAO_REGISTRADA: 'A decisão foi registrada. O resultado ainda não foi publicado ao empreendedor.',
}

export async function buscarSituacao(id: string): Promise<SituacaoDaProposta> {
  const { data } = await api.get<SituacaoDaProposta>(`/propostas/${id}/status`)
  return data
}

export async function buscarHistorico(id: string): Promise<EventoDoHistorico[]> {
  const { data } = await api.get<EventoDoHistorico[]>(`/propostas/${id}/historico`)
  return data
}

/** A tela continua aberta com o que foi digitado; basta entrar de novo. */
export const SESSAO_EXPIRADA =
  'Sua sessão expirou. Entre de novo em outra aba do navegador e volte aqui para salvar: o que você digitou continua nesta tela.'

export function sessaoExpirou(erro: unknown): boolean {
  return axios.isAxiosError(erro) && erro.response?.status === 401
}

/** Mensagens de erro devolvidas pela API, ou a mensagem padrão informada. */
export function mensagensDeErro(erro: unknown, padrao: string): string[] {
  if (axios.isAxiosError(erro)) {
    if (erro.response?.status === 413) return ['O arquivo deve ter no máximo 10 MB.']
    if (erro.response?.status === 401) return [SESSAO_EXPIRADA]
    const mensagem = erro.response?.data?.message
    if (Array.isArray(mensagem) && mensagem.length > 0) return mensagem.map(String)
    if (typeof mensagem === 'string' && erro.response && erro.response.status < 500) return [mensagem]
  }
  return [padrao]
}

export function formatarTamanho(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`
}

export function formatarHora(data: Date): string {
  return data.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' })
}

export function formatarDataHora(iso: string): string {
  return new Date(iso).toLocaleString('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: 'America/Sao_Paulo',
  })
}
