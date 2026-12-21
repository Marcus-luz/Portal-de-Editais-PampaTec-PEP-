import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { criarQueryClient } from '../queryClient'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../api'
import App from '../App'
import type { AuthUser } from '../auth'
import type { PropostaNoPainel } from '../proposta/propostas'

vi.mock('../api', () => ({ api: { get: vi.fn(), post: vi.fn(), defaults: {} }, getHealth: vi.fn() }))
const apiGet = vi.mocked(api.get)

const gestora: AuthUser = { id: 'u2', email: 'marta@exemplo.com', name: 'Marta Andrade', role: 'GESTOR' }
const empreendedor: AuthUser = { id: 'u1', email: 'lucas@exemplo.com', name: 'Lucas Almeida', role: 'EMPREENDEDOR' }
const avaliador: AuthUser = { id: 'u3', email: 'ana@exemplo.com', name: 'Ana Souza', role: 'AVALIADOR' }

function proposta(n: number, campos: Partial<PropostaNoPainel> = {}): PropostaNoPainel {
  return {
    id: `p${n}`,
    titulo: `Proposta ${n}`,
    empreendedor: `Pessoa ${n}`,
    edital: { id: 'e1', numeroEdital: '001/2026', titulo: 'Edital de Incubação' },
    etapa: { id: 'TRIAGEM', rotulo: 'Triagem' },
    status: 'SUBMETIDO',
    submetidoEm: '2026-11-12T15:00:00.000Z',
    atualizadoEm: '2026-11-12T15:00:00.000Z',
    ...campos,
  }
}

/** Simula a API; `paginas` são as listas devolvidas para cada número de página. */
function simularApi(usuario: AuthUser, paginas: PropostaNoPainel[][] | 'erro', total?: number) {
  apiGet.mockImplementation(async (url: string, config?: { params?: unknown }) => {
    if (url === '/auth/me') return { data: { user: usuario } }
    if (url === '/editais') return { data: [] }
    if (url === '/propostas' && paginas !== 'erro') {
      const pagina = (config?.params as { pagina: number } | undefined)?.pagina ?? 1
      const itens = paginas[pagina - 1] ?? []
      return { data: { itens, total: total ?? paginas.flat().length, pagina, porPagina: 20 } }
    }
    throw new Error(`rota inesperada: ${url}`)
  })
}

function abrir(rota: string) {
  const queryClient = criarQueryClient({ retry: false })
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[rota]}><App /></MemoryRouter>
    </QueryClientProvider>,
  )
  return userEvent.setup()
}

describe('Painel do gestor', () => {
  beforeEach(() => vi.clearAllMocks())

  it('lista as propostas com título, empreendedor, edital, etapa e status em texto', async () => {
    simularApi(gestora, [[
      proposta(1),
      proposta(2, { status: 'EM_AVALIACAO', etapa: { id: 'AVALIACAO', rotulo: 'Avaliação' } }),
      proposta(3, { status: 'RESULTADO_PUBLICADO', etapa: { id: 'RESULTADO', rotulo: 'Resultado' }, edital: null, empreendedor: '' }),
    ]])
    abrir('/propostas')

    const tabela = await screen.findByRole('table', { name: /propostas enviadas/i })
    expect(within(tabela).getAllByRole('columnheader').map((th) => th.textContent)).toEqual([
      'Título', 'Empreendedor', 'Edital', 'Etapa atual', 'Status', 'Enviada em',
    ])
    const linhas = within(tabela).getAllByRole('row').slice(1).map((linha) =>
      within(linha).getAllByRole('cell').map((celula) => celula.textContent),
    )
    expect(linhas).toEqual([
      ['Pessoa 1', '001/2026 – Edital de Incubação', 'Triagem', 'Enviada', '12/11/2026'],
      ['Pessoa 2', '001/2026 – Edital de Incubação', 'Avaliação', 'Em avaliação', '12/11/2026'],
      ['—', '—', 'Resultado', 'Resultado publicado', '12/11/2026'],
    ])
    expect(within(tabela).getByRole('rowheader', { name: 'Proposta 2' })).toBeInTheDocument()
    expect(screen.getByText('Página 1 de 1 · 3 propostas')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /próxima/i })).not.toBeInTheDocument()
  })

  it('pagina a lista', async () => {
    const primeira = Array.from({ length: 20 }, (_, i) => proposta(i + 1))
    simularApi(gestora, [primeira, [proposta(21), proposta(22)]])
    const usuario = abrir('/propostas')

    expect(await screen.findByText('Página 1 de 2 · 22 propostas')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /anterior/i })).toBeDisabled()
    await usuario.click(screen.getByRole('button', { name: /próxima/i }))

    expect(await screen.findByText('Página 2 de 2 · 22 propostas')).toBeInTheDocument()
    expect(apiGet).toHaveBeenCalledWith('/propostas', { params: { pagina: 2, porPagina: 20 } })
    expect(screen.getByRole('rowheader', { name: 'Proposta 21' })).toBeInTheDocument()
    expect(screen.queryByRole('rowheader', { name: 'Proposta 1' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /próxima/i })).toBeDisabled()
  })

  it('mostra o estado vazio e o erro de consulta', async () => {
    simularApi(gestora, [[]])
    abrir('/propostas')
    expect(await screen.findByRole('heading', { name: /nenhuma proposta enviada ainda/i })).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })

  it('avisa quando a consulta falha', async () => {
    simularApi(gestora, 'erro')
    abrir('/propostas')
    expect(await screen.findByRole('alert')).toHaveTextContent(/não foi possível carregar as propostas/i)
  })

  it('o gestor chega ao painel pelo menu e pelo início', async () => {
    simularApi(gestora, [[proposta(1)]])
    const usuario = abrir('/')

    expect(await screen.findByRole('link', { name: /ver propostas/i })).toHaveAttribute('href', '/propostas')
    await usuario.click(within(screen.getByRole('navigation', { name: 'Menu principal' })).getByRole('link', { name: 'Propostas' }))
    expect(await screen.findByRole('rowheader', { name: 'Proposta 1' })).toBeInTheDocument()
  })

  it.each([empreendedor, avaliador])('quem não é gestor não vê o item no menu nem abre a tela pela URL', async (usuarioDaSessao) => {
    apiGet.mockImplementation(async (url: string) => {
      if (url === '/auth/me') return { data: { user: usuarioDaSessao } }
      if (url === '/propostas') throw new Error('o painel não deveria ser consultado')
      return { data: [] }
    })
    abrir('/propostas')

    expect(await screen.findByRole('heading', { name: /bem-vindo ao portal/i })).toBeInTheDocument()
    const menu = within(screen.getByRole('navigation', { name: 'Menu principal' }))
    expect(menu.queryByRole('link', { name: 'Propostas' })).not.toBeInTheDocument()
    expect(apiGet).not.toHaveBeenCalledWith('/propostas', expect.anything())
  })
})
