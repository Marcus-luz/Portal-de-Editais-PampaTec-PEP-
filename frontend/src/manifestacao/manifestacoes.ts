import { api } from '../api'

export interface Edital {
  id: string
  numeroEdital: string
  ano: number
  titulo: string
  tipoEdital: 'INCUBACAO' | 'ASSOCIADA'
  descricao: string | null
  dataAbertura: string | null
  dataEncerramento: string | null
  rubrica?: import('../pages/GestaoRubricaPage').Rubrica
}

export interface Manifestacao {
  id: string
  nomeEmpreendedor: string
  tituloProposta: string
  baseTecnologica: string
  editalId: string
  edital?: Edital
  status: 'MANIFESTACAO_REGISTRADA'
  criadoEm: string
}

export async function listarEditais(): Promise<Edital[]> {
  const { data } = await api.get<Edital[]>('/editais')
  return data
}

export async function listarMinhasManifestacoes(): Promise<Manifestacao[]> {
  const { data } = await api.get<Manifestacao[]>('/manifestacoes/minhas')
  return data
}

export function formatarData(iso: string | null): string {
  if (!iso) return '—'
  return new Date(iso).toLocaleDateString('pt-BR', { timeZone: 'UTC' })
}

export const TIPO_EDITAL: Record<Edital['tipoEdital'], string> = {
  INCUBACAO: 'Incubação',
  ASSOCIADA: 'Empresa associada',
}
