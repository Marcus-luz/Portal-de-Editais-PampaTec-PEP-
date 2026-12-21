import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { criarQueryClient } from '../queryClient'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../api'
import App from '../App'
import type { AuthUser } from '../auth'
import type { AvaliadorDesignado, Proposta, SituacaoDaAvaliacao, StatusProposta } from './propostas'

vi.mock('../api', () => ({
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn(), defaults: {} },
  getHealth: vi.fn(),
}))
const apiGet = vi.mocked(api.get)
const apiPost = vi.mocked(api.post)
const apiDelete = vi.mocked(api.delete)

const gestora: AuthUser = { id: 'u2', email: 'marta@exemplo.com', name: 'Marta Andrade', role: 'GESTOR' }
const pessoas = [1, 2, 3].map((n) => ({
  usuarioId: `a${n}`,
  nome: `Avaliador ${n}`,
  email: `av${n}@exemplo.com`,
  instituicao: null,
  areaExpertise: n === 1 ? 'IoT' : null,
}))
const designado = (n: number, avaliacao: SituacaoDaAvaliacao = 'NAO_INICIADA'): AvaliadorDesignado => ({
  usuarioId: `a${n}`,
  nome: `Avaliador ${n}`,
  email: `av${n}@exemplo.com`,
  designadoEm: '2026-11-13T15:00:00.000Z',
  designadoPor: 'Marta Andrade',
  avaliacao,
})

function proposta(status: StatusProposta): Proposta {
  return {
    id: 'p1',
    manifestacaoId: 'm1',
    titulo: 'Irrigação inteligente',
    status,
    editavel: false,
    edital: null,
    criadoEm: '2026-11-11T12:00:00.000Z',
    submetidoEm: '2026-11-12T15:00:00.000Z',
    atualizadoEm: '2026-11-12T15:00:00.000Z',
    resumoExecutivo: 'Resumo',
    potencialPoluidor: 'BAIXO',
    respostas: {},
    documentos: [],
  }
}

/** Simula a API; `estado.designados` muda ao designar e remover. */
function simularApi(status: StatusProposta, designados: AvaliadorDesignado[] = []) {
  const estado = { designados }
  const resposta = () => ({
    data: { editavel: status === 'EM_AVALIACAO', minimo: 1, maximo: 7, avaliadores: estado.designados },
  })
  apiGet.mockImplementation(async (url: string) => {
    if (url === '/auth/me') return { data: { user: gestora } }
    if (url === '/propostas/formulario') return { data: [] }
    if (url === '/propostas/p1') return { data: proposta(status) }
    if (url === '/propostas/p1/historico') return { data: [] }
    if (url === '/propostas/p1/triagem') return { data: { baseTecnologica: 'IoT', triagens: [] } }
    if (url === '/propostas/p1/avaliadores') return resposta()
    if (url === '/avaliadores') return { data: pessoas }
    if (url === '/propostas/p1/status') {
      return { data: { id: 'p1', titulo: 'x', status, etapa: 'AVALIACAO', etapas: [], justificativa: null, atualizadoEm: '2026-11-12T15:00:00.000Z' } }
    }
    throw new Error(`rota inesperada: ${url}`)
  })
  apiPost.mockImplementation(async (_url: string, corpo?: unknown) => {
    const { usuarioId } = corpo as { usuarioId: string }
    estado.designados = [...estado.designados, designado(Number(usuarioId.slice(1)))]
    return resposta()
  })
  apiDelete.mockImplementation(async (url: string) => {
    estado.designados = estado.designados.filter((a) => !url.endsWith(`/${a.usuarioId}`))
    return resposta()
  })
}

function abrir() {
  const queryClient = criarQueryClient({ retry: false })
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/propostas/p1']}><App /></MemoryRouter>
    </QueryClientProvider>,
  )
  return userEvent.setup()
}
const cartao = () => screen.findByRole('region', { name: 'Avaliadores' })

describe('Designação de avaliadores (gestor)', () => {
  beforeEach(() => vi.clearAllMocks())

  it('designa um avaliador e ele sai da lista de opções', async () => {
    simularApi('EM_AVALIACAO')
    const usuario = abrir()

    const avaliadores = await cartao()
    expect(within(avaliadores).getByText(/nenhum avaliador designado/i)).toBeInTheDocument()
    const selecao = await within(avaliadores).findByLabelText('Designar avaliador')
    const designar = within(avaliadores).getByRole('button', { name: 'Designar' })
    expect(designar).toBeDisabled()
    expect(within(selecao).getAllByRole('option').map((o) => o.textContent)).toEqual([
      'Selecione um avaliador',
      'Avaliador 1 — IoT (av1@exemplo.com)',
      'Avaliador 2 (av2@exemplo.com)',
      'Avaliador 3 (av3@exemplo.com)',
    ])

    await usuario.selectOptions(selecao, 'a2')
    await usuario.click(designar)

    expect(apiPost).toHaveBeenCalledWith('/propostas/p1/avaliadores', { usuarioId: 'a2' })
    const lista = await within(avaliadores).findByRole('list', { name: 'Avaliadores designados' })
    expect(within(lista).getByRole('listitem')).toHaveTextContent('Avaliador 2')
    expect(within(lista).getByRole('listitem')).toHaveTextContent('por Marta Andrade')
    expect(within(avaliadores).getByText(/1 de 7 avaliadores designados/i)).toBeInTheDocument()
    expect(within(selecao).queryByRole('option', { name: /avaliador 2/i })).not.toBeInTheDocument()
    expect(selecao).toHaveValue('')
  })

  it('remover pede confirmação', async () => {
    simularApi('EM_AVALIACAO', [designado(1), designado(2)])
    const usuario = abrir()

    const avaliadores = await cartao()
    await usuario.click(await within(avaliadores).findByRole('button', { name: 'Remover Avaliador 1' }))
    expect(apiDelete).not.toHaveBeenCalled()
    await usuario.click(within(avaliadores).getByRole('button', { name: 'Confirmar a remoção de Avaliador 1' }))

    expect(apiDelete).toHaveBeenCalledWith('/propostas/p1/avaliadores/a1')
    expect(await within(avaliadores).findByText(/1 de 7 avaliadores designados/i)).toBeInTheDocument()
    expect(within(avaliadores).queryByText('Avaliador 1')).not.toBeInTheDocument()
  })

  it('quem já enviou a avaliação não tem botão de remover', async () => {
    simularApi('EM_AVALIACAO', [designado(1, 'FINALIZADA'), designado(2, 'RASCUNHO')])
    abrir()

    const avaliadores = await cartao()
    expect(await within(avaliadores).findByText('Avaliação enviada')).toBeInTheDocument()
    expect(within(avaliadores).getByText('Avaliação em rascunho')).toBeInTheDocument()
    expect(within(avaliadores).queryByRole('button', { name: 'Remover Avaliador 1' })).not.toBeInTheDocument()
    expect(within(avaliadores).getByRole('button', { name: 'Remover Avaliador 2' })).toBeInTheDocument()
  })

  it('com 7 avaliadores não oferece designar mais', async () => {
    simularApi('EM_AVALIACAO', [1, 2, 3, 4, 5, 6, 7].map((n) => designado(n)))
    abrir()

    const avaliadores = await cartao()
    expect(await within(avaliadores).findByText(/número máximo de avaliadores/i)).toBeInTheDocument()
    expect(within(avaliadores).queryByLabelText('Designar avaliador')).not.toBeInTheDocument()
  })

  it('mostra o erro da API ao designar', async () => {
    simularApi('EM_AVALIACAO')
    apiPost.mockRejectedValue({
      isAxiosError: true,
      response: { status: 409, data: { message: 'Este avaliador já está designado para a proposta.' } },
    })
    const usuario = abrir()

    const avaliadores = await cartao()
    await usuario.selectOptions(await within(avaliadores).findByLabelText('Designar avaliador'), 'a1')
    await usuario.click(within(avaliadores).getByRole('button', { name: 'Designar' }))
    expect(await within(avaliadores).findByRole('alert')).toHaveTextContent(/já está designado/i)
  })

  it('proposta decidida mostra os avaliadores só para consulta', async () => {
    simularApi('RESULTADO_PUBLICADO', [designado(1, 'FINALIZADA')])
    abrir()

    const avaliadores = await cartao()
    expect(await within(avaliadores).findByText('Avaliador 1')).toBeInTheDocument()
    expect(within(avaliadores).queryByRole('button')).not.toBeInTheDocument()
    expect(within(avaliadores).queryByLabelText('Designar avaliador')).not.toBeInTheDocument()
  })

  it('proposta que ainda não chegou à avaliação não mostra o cartão', async () => {
    simularApi('EM_TRIAGEM')
    abrir()

    expect(await screen.findByRole('region', { name: 'Triagem' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Avaliadores' })).not.toBeInTheDocument()
  })
})
