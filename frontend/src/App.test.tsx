import { QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { criarQueryClient } from './queryClient'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from './api'
import App from './App'
import type { AuthUser } from './auth'

vi.mock('./api', () => ({ api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), defaults: {} }, getHealth: vi.fn() }))
const apiGet = vi.mocked(api.get)
const apiPost = vi.mocked(api.post)
const apiPatch = vi.mocked(api.patch)

const empreendedor: AuthUser = { id: 'u1', email: 'lucas@exemplo.com', name: 'Lucas Almeida', role: 'EMPREENDEDOR' }
const gestora: AuthUser = { id: 'u2', email: 'marta@exemplo.com', name: 'Marta Andrade', role: 'GESTOR' }
const avaliador: AuthUser = { id: 'u3', email: 'ana@exemplo.com', name: 'Ana Silva', role: 'AVALIADOR' }

const edital = {
  id: '00000000-0000-0000-0000-000000000001',
  numeroEdital: '001/2026',
  ano: 2026,
  titulo: 'Edital de Incubação',
  tipoEdital: 'INCUBACAO',
  descricao: null,
  dataAbertura: '2026-01-01T03:00:00.000Z',
  dataEncerramento: '2026-12-31T03:00:00.000Z',
}
const manifestacao = {
  id: 'm1',
  nomeEmpreendedor: 'Lucas Almeida',
  tituloProposta: 'Irrigação inteligente',
  baseTecnologica: 'Sensores IoT',
  editalId: edital.id,
  edital,
  status: 'MANIFESTACAO_REGISTRADA',
  criadoEm: '2026-11-11T12:00:00.000Z',
}

/** Simula a API: `usuario` nulo equivale a sessão inexistente. */
function simularApi(usuario: AuthUser | null, manifestacoes: unknown[] = [], editaisGerenciados: unknown[] = [{ ...edital, ativo: true }], notificacoes: unknown[] = []) {
  apiGet.mockImplementation(async (url: string) => {
    if (url === '/auth/me') {
      if (!usuario) throw new Error('401')
      return { data: { user: usuario } }
    }
    if (url === '/editais') return { data: [edital] }
    if (url === '/notificacoes') return { data: { itens: notificacoes, naoLidas: notificacoes.length, proximo: null } }
    if (url === '/gestao/editais') return { data: editaisGerenciados }
    if (url === '/gestao/rubrica') return {
      data: {
        id: 'pampatec-mvp-v1',
        nome: 'Rubrica',
        pontuacaoMaxima: 5,
        criterios: [
          { id: 'inovacao', nome: 'Inovação e Diferencial', descricao: 'Descrição', peso: 0.2, notaMinima: 0, notaMaxima: 5 },
        ],
      },
    }
    if (url === '/manifestacoes/minhas') return { data: manifestacoes }
    if (url === '/propostas/minhas') return { data: [] }
    throw new Error(`rota inesperada: ${url}`)
  })
}

function abrir(rota: string) {
  const queryClient = criarQueryClient({ retry: false })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[rota]}><App /></MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('App', () => {
  beforeEach(() => vi.clearAllMocks())

  it('sem sessão, leva para o login', async () => {
    simularApi(null)
    abrir('/minhas-propostas')
    expect(await screen.findByRole('heading', { name: /bem-vindo de volta/i })).toBeInTheDocument()
  })

  it.each([gestora, avaliador])('entra direto com os campos preenchidos pelo navegador ($role)', async (conta) => {
    simularApi(null)
    apiPost.mockResolvedValue({ data: { user: conta } })
    abrir('/login')

    // Simula preenchimento automático que não dispara change antes do envio.
    const email = await screen.findByLabelText<HTMLInputElement>('E-mail')
    const senha = screen.getByLabelText<HTMLInputElement>('Senha')
    email.value = conta.email
    senha.value = 'senha-de-teste'
    fireEvent.submit(screen.getByRole('form'))

    expect(apiPost).toHaveBeenCalledWith('/auth/login', { email: conta.email, password: 'senha-de-teste' })
    expect(await screen.findByLabelText(`Menu da conta de ${conta.name}`)).toBeInTheDocument()
  })

  it('mantém o tema escuro entre o login e a área autenticada e permite voltar ao claro', async () => {
    simularApi(null)
    apiPost.mockResolvedValue({ data: { user: empreendedor } })
    const usuario = userEvent.setup()
    abrir('/login')

    try {
      const alternar = await screen.findByRole('button', { name: 'Modo escuro' })
      expect(alternar).toHaveAttribute('aria-pressed', 'false')
      await usuario.click(alternar)
      expect(document.documentElement).toHaveAttribute('data-tema', 'escuro')
      expect(localStorage.getItem('pampatec-tema')).toBe('escuro')

      await usuario.type(screen.getByLabelText('E-mail'), empreendedor.email)
      await usuario.type(screen.getByLabelText('Senha'), 'senha-de-teste')
      await usuario.click(screen.getByRole('button', { name: 'Entrar' }))
      const menu = within(await screen.findByRole('banner'))
      const alternarNoHeader = menu.getByRole('button', { name: 'Modo escuro' })
      expect(alternarNoHeader).toHaveAttribute('aria-pressed', 'true')

      await usuario.click(alternarNoHeader)
      expect(document.documentElement).toHaveAttribute('data-tema', 'claro')
      expect(localStorage.getItem('pampatec-tema')).toBe('claro')
    } finally {
      delete document.documentElement.dataset.tema
      localStorage.removeItem('pampatec-tema')
    }
  })

  it.each([
    [empreendedor, 'RESULTADO_PUBLICADO', 'resultado-proposta'],
    [gestora, 'PROPOSTA_RECEBIDA', 'triagem-proposta'],
    [gestora, 'PRONTA_PARA_DESIGNACAO', 'designacao-avaliadores'],
    [gestora, 'AVALIACAO_ENVIADA', 'consolidacao-avaliacoes'],
    [avaliador, 'PROPOSTA_ATRIBUIDA', 'avaliacao-proposta'],
  ] as const)('abre a seção da proposta pelo sino (%#)', async (conta, tipo, secao) => {
    const propostaId = '00000000-0000-0000-0000-000000000011'
    simularApi(conta, [], [], [{
      id: 'evento:1',
      tipo,
      propostaId,
      titulo: 'Proposta de teste',
      ocorreuEm: '2026-12-13T12:00:00.000Z',
      lida: false,
    }])
    apiPatch.mockResolvedValue({ data: null })
    const usuario = userEvent.setup()
    abrir('/')

    const sino = await screen.findByLabelText('Notificações, 1 não lida')
    await usuario.click(sino)
    const painel = await screen.findByRole('region', { name: 'Notificações' })
    const notificacao = within(painel).getByRole('link', { name: /proposta de teste/i })
    expect(notificacao).toHaveAttribute('href', `/propostas/${propostaId}#${secao}`)
    await usuario.keyboard('{Escape}')
    expect(sino).toHaveFocus()
    await usuario.click(sino)
    await usuario.click(await within(painel).findByRole('link', { name: /proposta de teste/i }))
    expect(apiPatch).toHaveBeenCalledWith('/notificacoes/evento%3A1/lida')
  })

  it('empreendedor vê o menu completo, o nome e o papel', async () => {
    simularApi(empreendedor)
    abrir('/')

    const menu = within(await screen.findByRole('navigation', { name: /menu principal/i }))
    expect(menu.getAllByRole('link').map((link) => link.textContent)).toEqual([
      'Início',
      'Minhas Propostas',
      'Nova Inscrição',
      'Editais',
    ])
    expect(menu.getByRole('link', { name: 'Início' })).toHaveClass('active')
    expect(screen.getByText('Lucas Almeida')).toBeInTheDocument()
    expect(screen.getByText('(Empreendedor)')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Iniciar inscrição' })).toHaveAttribute('href', '/nova-inscricao')
  })

  it('gestor não vê as telas do empreendedor nem as acessa pela URL', async () => {
    simularApi(gestora)
    abrir('/nova-inscricao')

    const menu = within(await screen.findByRole('navigation', { name: /menu principal/i }))
    expect(menu.getAllByRole('link').map((link) => link.textContent)).toEqual(['Início', 'Propostas', 'Editais'])
    expect(screen.getByText('(Gestor)')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /ver propostas/i })).toBeInTheDocument()
    expect(screen.queryByLabelText(/título da proposta/i)).not.toBeInTheDocument()
  })

  it('gestor cadastra um edital pelo formulário', async () => {
    simularApi(gestora)
    apiPost.mockResolvedValue({ data: edital })
    const usuario = userEvent.setup()
    abrir('/gestao/editais')

    await usuario.click(await screen.findByRole('button', { name: 'Novo edital' }))
    await screen.findByRole('heading', { name: 'Cadastrar novo edital' })
    await usuario.type(screen.getByLabelText('Número'), '001/2026')
    await usuario.type(screen.getByLabelText('Título'), 'Edital de teste')
    const abertura = screen.getByLabelText(/data e hora de abertura/i)
    expect(abertura).toBeRequired()
    await usuario.click(screen.getByRole('button', { name: 'Criar edital' }))
    expect(apiPost).not.toHaveBeenCalled()
    fireEvent.change(abertura, { target: { value: '2026-07-20T15:30' } })
    fireEvent.change(screen.getByLabelText('Nota mínima para aprovação'), { target: { value: '3.75' } })
    await usuario.click(screen.getByRole('button', { name: 'Criar edital' }))

    expect(await screen.findByText('Edital cadastrado.')).toBeInTheDocument()
    expect(apiPost).toHaveBeenCalledWith('/gestao/editais', expect.objectContaining({
      numeroEdital: '001/2026',
      titulo: 'Edital de teste',
      tipoEdital: 'INCUBACAO',
      dataAbertura: new Date('2026-07-20T15:30').toISOString(),
      rubrica: expect.objectContaining({ pontuacaoMinimaAprovacao: 3.75 }),
      ativo: false,
    }))
  })

  it.each([empreendedor, avaliador, gestora])('exibe o edital em leitura para $role e reserva a edição ao gestor', async (conta) => {
    simularApi(conta)
    const usuario = userEvent.setup()
    abrir('/editais')

    const gestor = conta.role === 'GESTOR'
    await screen.findByRole('heading', { name: 'Editais', level: 1 })
    const busca = await screen.findByRole('searchbox', { name: 'Buscar edital' })
    await usuario.type(busca, 'edital que nao existe')
    expect(screen.getByText('Nenhum edital encontrado.')).toBeInTheDocument()
    await usuario.clear(busca)
    await usuario.type(busca, 'INCUBACAO')
    if (gestor) {
      expect(screen.getByRole('button', { name: 'Filtrar' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Novo edital' })).toBeInTheDocument()
      expect(await screen.findByRole('button', { name: 'Editar' })).toBeInTheDocument()
    } else {
      expect(screen.queryByRole('button', { name: 'Filtrar' })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Novo edital' })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Editar' })).not.toBeInTheDocument()
    }
    await usuario.click(await screen.findByRole('link', { name: 'Visualizar edital: Edital de Incubação' }))
    const detalhes = await screen.findByRole('article', { name: 'Edital de Incubação' })
    expect(within(detalhes).getByText('Abertura')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Editar' })).not.toBeInTheDocument()
    await usuario.click(within(detalhes).getByRole('link', { name: 'Voltar aos editais' }))
    expect(await screen.findByRole('link', { name: 'Visualizar edital: Edital de Incubação' })).toBeInTheDocument()
    if (gestor) {
      await usuario.click(screen.getByRole('button', { name: 'Editar' }))
      expect(screen.getByRole('heading', { name: 'Editar edital: Edital de Incubação' })).toBeInTheDocument()
      expect(screen.getByLabelText('Título')).toHaveValue('Edital de Incubação')
    }
  })

  it('gestor combina busca, período de inscrições e situação do edital', async () => {
    const editaisGerenciados = [
      { ...edital, id: 'aberto', titulo: 'Incubação aberta', ativo: true, dataAbertura: '2000-01-01T00:00:00Z', dataEncerramento: null },
      { ...edital, id: 'encerrado', titulo: 'Incubação anterior', ativo: true, dataAbertura: '2000-01-01T00:00:00Z', dataEncerramento: '2001-01-01T00:00:00Z' },
      { ...edital, id: 'inativo', titulo: 'Incubação arquivada', ativo: false, dataAbertura: '2000-01-01T00:00:00Z', dataEncerramento: '2001-01-01T00:00:00Z' },
      { ...edital, id: 'futuro', titulo: 'Incubação futura', ativo: true, dataAbertura: '2199-01-01T00:00:00Z', dataEncerramento: null },
    ]
    simularApi(gestora, [], editaisGerenciados)
    const usuario = userEvent.setup()
    abrir('/gestao/editais')

    await usuario.click(await screen.findByRole('button', { name: 'Filtrar' }))
    const periodo = screen.getByRole('combobox', { name: 'Período de inscrições' })
    const situacao = screen.getByRole('combobox', { name: 'Situação do edital' })
    const titulos = () => screen.getAllByRole('heading', { level: 3 }).map((titulo) => titulo.textContent)
    await usuario.selectOptions(periodo, 'abertos')
    expect(titulos()).toEqual(['Incubação aberta'])
    await usuario.selectOptions(periodo, 'encerrados')
    expect(titulos()).toEqual(['Incubação anterior', 'Incubação arquivada'])
    await usuario.selectOptions(situacao, 'ativos')
    expect(titulos()).toEqual(['Incubação anterior'])
    await usuario.selectOptions(situacao, 'inativos')
    expect(titulos()).toEqual(['Incubação arquivada'])
    await usuario.selectOptions(periodo, 'todos')
    await usuario.selectOptions(situacao, 'todos')
    await usuario.type(screen.getByRole('searchbox', { name: 'Buscar edital' }), 'futura')
    expect(titulos()).toEqual(['Incubação futura'])
  })

  it('Minhas Propostas lista as manifestações com o status em texto', async () => {
    simularApi(empreendedor, [manifestacao])
    abrir('/minhas-propostas')

    expect(await screen.findByRole('heading', { name: 'Irrigação inteligente' })).toBeInTheDocument()
    expect(screen.getByText('Manifestação registrada')).toBeInTheDocument()
    expect(screen.getByText('001/2026 – Edital de Incubação')).toBeInTheDocument()
    expect(screen.getByText('11/11/2026')).toBeInTheDocument()
  })

  it('Minhas Propostas mostra o estado vazio com atalho para a inscrição', async () => {
    simularApi(empreendedor, [])
    abrir('/minhas-propostas')

    expect(await screen.findByRole('heading', { name: /ainda não tem propostas/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /iniciar nova inscrição/i })).toHaveAttribute('href', '/nova-inscricao')
  })

  it('Minhas Propostas avisa quando a consulta falha', async () => {
    simularApi(empreendedor)
    apiGet.mockImplementation(async (url: string) => {
      if (url === '/auth/me') return { data: { user: empreendedor } }
      throw new Error('falha')
    })
    abrir('/minhas-propostas')
    expect(await screen.findByRole('alert')).toHaveTextContent(/não foi possível carregar/i)
  })

  it('Editais lista as chamadas abertas e oferece a inscrição ao empreendedor', async () => {
    simularApi(empreendedor)
    abrir('/editais')

    expect(await screen.findByRole('heading', { name: 'Edital de Incubação' })).toBeInTheDocument()
    expect(screen.getByText('Incubação')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /inscrever-se/i })).toBeInTheDocument()
  })

  it('Nova Inscrição sugere o nome do usuário e envia a manifestação', async () => {
    simularApi(empreendedor)
    apiPost.mockResolvedValue({ data: manifestacao })
    const usuario = userEvent.setup()
    abrir('/nova-inscricao')

    expect(await screen.findByLabelText(/nome do empreendedor/i)).toHaveValue('Lucas Almeida')
    await usuario.type(screen.getByLabelText(/título da proposta/i), 'Irrigação inteligente')
    await usuario.type(screen.getByLabelText(/base tecnológica/i), 'Sensores IoT')
    await usuario.selectOptions(await screen.findByLabelText(/edital/i), edital.id)
    await usuario.click(screen.getByRole('button', { name: /enviar proposta/i }))

    expect(apiPost).toHaveBeenCalledWith('/manifestacoes', {
      nomeEmpreendedor: 'Lucas Almeida',
      tituloProposta: 'Irrigação inteligente',
      baseTecnologica: 'Sensores IoT',
      editalId: edital.id,
    })
    expect(await screen.findByRole('alert')).toHaveTextContent(/registrada com sucesso/i)
  })

  it('Sair encerra a sessão e volta para o login', async () => {
    simularApi(empreendedor)
    apiPost.mockResolvedValue({ data: undefined })
    const usuario = userEvent.setup()
    abrir('/')

    await usuario.click(await screen.findByLabelText(/menu da conta/i))
    await usuario.click(screen.getByRole('button', { name: 'Sair' }))
    expect(apiPost).toHaveBeenCalledWith('/auth/logout')
    expect(await screen.findByRole('heading', { name: /bem-vindo de volta/i })).toBeInTheDocument()
  })

  it('outro usuário na mesma aba não vê, nem por um instante, as propostas do anterior', async () => {
    simularApi(empreendedor, [manifestacao])
    const usuario = userEvent.setup()
    abrir('/minhas-propostas')
    expect(await screen.findByText('Irrigação inteligente')).toBeInTheDocument()

    apiPost.mockImplementation(async (url: string) =>
      url === '/auth/login' ? { data: { user: { ...empreendedor, id: 'u9', name: 'Marina Costa' } } } : { data: undefined },
    )
    await usuario.click(screen.getByLabelText(/menu da conta/i))
    await usuario.click(screen.getByRole('button', { name: 'Sair' }))
    await screen.findByRole('heading', { name: /bem-vindo de volta/i })

    // A lista do novo usuário demora a responder: enquanto isso, a tela não
    // pode mostrar o que ficou em memória do usuário anterior.
    apiGet.mockImplementation(async (url: string) => {
      if (url === '/manifestacoes/minhas' || url === '/propostas/minhas') return new Promise(() => undefined)
      throw new Error(`rota inesperada: ${url}`)
    })
    await usuario.type(screen.getByLabelText('E-mail'), 'marina@exemplo.com')
    await usuario.type(screen.getByLabelText('Senha'), 'senha-teste-123')
    await usuario.click(screen.getByRole('button', { name: 'Entrar' }))
    await screen.findByText('Marina Costa')
    await usuario.click(within(screen.getByRole('navigation', { name: 'Menu principal' })).getByRole('link', { name: 'Minhas Propostas' }))

    expect(await screen.findByRole('status')).toHaveTextContent(/carregando/i)
    expect(screen.queryByText('Irrigação inteligente')).not.toBeInTheDocument()
  })

  it('troca de conta encerra a sessao e preenche o e-mail do gestor', async () => {
    simularApi(empreendedor)
    apiPost.mockResolvedValue({ data: undefined })
    const usuario = userEvent.setup()
    abrir('/')

    await usuario.click(await screen.findByLabelText(/menu da conta/i))
    await usuario.click(screen.getByRole('button', { name: 'Entrar como Gestor' }))

    expect(apiPost).toHaveBeenCalledWith('/auth/logout')
    expect(await screen.findByLabelText('E-mail')).toHaveValue('gestor@demo.example')
    expect(screen.getByLabelText('Senha')).toHaveValue('')
  })
})
