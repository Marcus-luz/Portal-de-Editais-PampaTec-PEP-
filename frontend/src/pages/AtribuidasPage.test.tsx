import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { criarQueryClient } from '../queryClient'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../api'
import App from '../App'
import type { AuthUser } from '../auth'
import type { Proposta, PropostaAtribuida } from '../proposta/propostas'

vi.mock('../api', () => ({
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn(), defaults: {} },
  getHealth: vi.fn(),
}))
const apiGet = vi.mocked(api.get)

const avaliadora: AuthUser = { id: 'u3', email: 'ana@exemplo.com', name: 'Ana Souza', role: 'AVALIADOR' }
const gestora: AuthUser = { id: 'u2', email: 'marta@exemplo.com', name: 'Marta Andrade', role: 'GESTOR' }
const empreendedor: AuthUser = { id: 'u1', email: 'lucas@exemplo.com', name: 'Lucas Almeida', role: 'EMPREENDEDOR' }

const atribuida = (n: number, campos: Partial<PropostaAtribuida> = {}): PropostaAtribuida => ({
  id: `p${n}`,
  titulo: `Proposta ${n}`,
  edital: { id: 'e1', numeroEdital: '001/2026', titulo: 'Edital de Incubação' },
  etapa: { id: 'AVALIACAO', rotulo: 'Avaliação' },
  status: 'EM_AVALIACAO',
  designadoEm: '2026-11-13T15:00:00.000Z',
  avaliacao: 'NAO_INICIADA',
  ...campos,
})
const detalhe: Proposta = {
  id: 'p1',
  manifestacaoId: 'm1',
  titulo: 'Proposta 1',
  status: 'EM_AVALIACAO',
  editavel: false,
  edital: { id: 'e1', numeroEdital: '001/2026', titulo: 'Edital de Incubação' },
  criadoEm: '2026-11-11T12:00:00.000Z',
  submetidoEm: '2026-11-12T15:00:00.000Z',
  atualizadoEm: '2026-11-12T15:00:00.000Z',
  resumoExecutivo: 'Resumo para a banca',
  potencialPoluidor: 'BAIXO',
  respostas: {},
  documentos: [
    {
      id: 'd1',
      tipoDocumento: 'PLANO_DE_NEGOCIO',
      versao: 1,
      nomeArquivo: 'plano.pdf',
      mimeType: 'application/pdf',
      tamanhoBytes: 2048,
      enviadoEm: '2026-11-12T14:00:00.000Z',
    },
  ],
}

/** Simula a API; rotas fora do que o avaliador pode chamar derrubam o teste. */
function simularApi(usuario: AuthUser, atribuidas: PropostaAtribuida[] | 'erro', acesso: 'ok' | 'negado' = 'ok') {
  apiGet.mockImplementation(async (url: string) => {
    if (url === '/auth/me') return { data: { user: usuario } }
    if (url === '/editais') return { data: [] }
    if (url === '/avaliador/propostas' && atribuidas !== 'erro') return { data: atribuidas }
    if (url === '/propostas/formulario') {
      return {
        data: [
          {
            id: 'negocio',
            titulo: 'O Negócio',
            campos: [{ id: 'resumoExecutivo', rotulo: 'Resumo executivo', tipo: 'longo', obrigatorio: true, limite: 20000 }],
          },
        ],
      }
    }
    if (url === '/propostas/p1/avaliacao') {
      return { data: { rubrica: { id: 'r', nome: 'Rubrica', pontuacaoMaxima: 5, criterios: [] }, avaliacao: null, podeAvaliar: false } }
    }
    if (url === '/propostas/p1') {
      if (acesso === 'negado') {
        throw { isAxiosError: true, response: { status: 403, data: { message: 'Você não tem designação válida para esta proposta.' } } }
      }
      return { data: detalhe }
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

describe('Área do avaliador', () => {
  beforeEach(() => vi.clearAllMocks())

  it('lista as propostas atribuídas com status e a situação da avaliação', async () => {
    simularApi(avaliadora, [atribuida(1), atribuida(2, { avaliacao: 'RASCUNHO', edital: null }), atribuida(3, { avaliacao: 'FINALIZADA', status: 'DECISAO_REGISTRADA' })])
    abrir('/avaliacoes')

    const tabela = await screen.findByRole('table', { name: /propostas atribuídas a você/i })
    const linhas = within(tabela).getAllByRole('row').slice(1).map((linha) =>
      within(linha).getAllByRole('cell').map((celula) => celula.textContent),
    )
    expect(linhas).toEqual([
      ['001/2026 – Edital de Incubação', 'Em avaliação', 'Não iniciada', '13/11/2026'],
      ['—', 'Em avaliação', 'Em rascunho', '13/11/2026'],
      ['001/2026 – Edital de Incubação', 'Aguardando resultado', 'Enviada', '13/11/2026'],
    ])
    expect(within(tabela).getByRole('link', { name: 'Proposta 1' })).toHaveAttribute('href', '/propostas/p1')
  })

  it('mostra o estado vazio e o erro de consulta', async () => {
    simularApi(avaliadora, [])
    abrir('/avaliacoes')
    expect(await screen.findByRole('heading', { name: /nenhuma proposta atribuída a você/i })).toBeInTheDocument()
  })

  it('avisa quando a consulta falha', async () => {
    simularApi(avaliadora, 'erro')
    abrir('/avaliacoes')
    expect(await screen.findByRole('alert')).toHaveTextContent(/não foi possível carregar as propostas/i)
  })

  it('o avaliador chega à lista pelo início e pelo menu, e abre a proposta só para leitura', async () => {
    simularApi(avaliadora, [atribuida(1)])
    const usuario = abrir('/')

    expect(await screen.findByRole('link', { name: 'Ver propostas' })).toHaveAttribute('href', '/avaliacoes')
    const menu = within(screen.getByRole('navigation', { name: 'Menu principal' }))
    expect(menu.getAllByRole('link').map((link) => link.textContent)).toEqual(['Início', 'Propostas atribuídas', 'Editais'])
    await usuario.click(menu.getByRole('link', { name: 'Propostas atribuídas' }))
    await usuario.click(await screen.findByRole('link', { name: 'Proposta 1' }))

    expect(await screen.findByText('Resumo para a banca')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Baixar Plano de negócio' })).toBeInTheDocument()
    // O item do menu continua marcado dentro da proposta.
    expect(menu.getByRole('link', { name: 'Propostas atribuídas' })).toHaveClass('active')
    // Nada de edição, triagem, designação, situação nem andamento (a API simulada
    // falharia se a tela pedisse /status, /historico, /triagem ou /avaliadores).
    expect(screen.queryByRole('button', { name: /salvar rascunho|enviar proposta|iniciar triagem|designar|remover/i })).not.toBeInTheDocument()
    expect(screen.queryByLabelText(/arquivo:/i)).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Situação da proposta' })).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: /^(Triagem|Avaliadores)$/ })).not.toBeInTheDocument()
    expect(await screen.findByRole('region', { name: 'Avaliação' })).toBeInTheDocument()
    const chamadas = apiGet.mock.calls.map(([url]) => url)
    expect(chamadas.filter((url) => /status|historico|triagem|avaliadores$|pendencias/.test(url))).toEqual([])
  })

  it('proposta sem designação: mensagem de acesso negado, sem dados da proposta', async () => {
    simularApi(avaliadora, [], 'negado')
    abrir('/propostas/p1')

    const alerta = await screen.findByRole('alert')
    expect(alerta).toHaveTextContent(/você não tem acesso a esta proposta/i)
    expect(within(alerta).getByRole('link', { name: 'Propostas atribuídas' })).toHaveAttribute('href', '/avaliacoes')
    expect(screen.queryByText('Resumo para a banca')).not.toBeInTheDocument()
  })

  it.each([gestora, empreendedor])('quem não é avaliador não vê o item no menu nem abre a lista pela URL', async (usuarioDaSessao) => {
    apiGet.mockImplementation(async (url: string) => {
      if (url === '/auth/me') return { data: { user: usuarioDaSessao } }
      if (url === '/avaliador/propostas') throw new Error('a lista do avaliador não deveria ser consultada')
      return { data: [] }
    })
    abrir('/avaliacoes')

    expect(await screen.findByRole('heading', { name: /bem-vindo ao portal/i })).toBeInTheDocument()
    const menu = within(screen.getByRole('navigation', { name: 'Menu principal' }))
    expect(menu.queryByRole('link', { name: 'Propostas atribuídas' })).not.toBeInTheDocument()
    expect(apiGet).not.toHaveBeenCalledWith('/avaliador/propostas')
  })
})
