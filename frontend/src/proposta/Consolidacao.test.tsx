import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { criarQueryClient } from '../queryClient'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../api'
import App from '../App'
import type { AuthUser } from '../auth'
import type {
  AvaliacaoDaBanca,
  ConsolidacaoDaProposta,
  DecisaoRegistrada,
  Proposta,
  SituacaoDaAvaliacao,
  StatusProposta,
} from './propostas'

vi.mock('../api', () => ({
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn(), defaults: {} },
  getHealth: vi.fn(),
}))
const apiGet = vi.mocked(api.get)
const apiPost = vi.mocked(api.post)

const gestora: AuthUser = { id: 'u2', email: 'marta@exemplo.com', name: 'Marta Andrade', role: 'GESTOR' }
const CRITERIOS = [
  ['inovacao', 'Inovação e Diferencial'],
  ['modeloNegocio', 'Modelo de Negócio'],
  ['equipe', 'Equipe'],
  ['impacto', 'Impacto e Sustentabilidade'],
  ['viabilidade', 'Viabilidade de Mercado'],
] as const
const rubrica = {
  id: 'pampatec-mvp-v1',
  nome: 'Rubrica',
  pontuacaoMaxima: 5,
  criterios: CRITERIOS.map(([id, nome]) => ({ id, nome, descricao: '', peso: 0.2, notaMinima: 0, notaMaxima: 5 })),
}

function avaliador(n: number, situacao: SituacaoDaAvaliacao, nota = 4): AvaliacaoDaBanca {
  const finalizada = situacao === 'FINALIZADA'
  return {
    usuarioId: `a${n}`,
    nome: `Avaliador ${n}`,
    situacao,
    notas: finalizada ? Object.fromEntries(CRITERIOS.map(([id]) => [id, nota])) : null,
    pontuacaoTotal: finalizada ? nota : null,
    parecer: finalizada ? `Parecer do avaliador ${n}.` : null,
    avaliadoEm: finalizada ? '2026-11-13T15:00:00.000Z' : null,
  }
}

/** Consolidação com a mesma média em todos os critérios, salvo `equipe`. */
function consolidado(media: number, equipe = media, minimo = 2.5) {
  const criterios = CRITERIOS.map(([id, nome]) => {
    const valor = id === 'equipe' ? equipe : media
    return { id, nome, media: valor, notaMaxima: 5, minimo, atingeMinimo: valor >= minimo }
  })
  const total = Math.round(((media * 4 + equipe) / 5) * 100) / 100
  return {
    criterios,
    pontuacaoTotal: total,
    pontuacaoMaxima: 5,
    minimoTotal: minimo,
    atingeMinimoTotal: total >= minimo,
    atendeMinimos: total >= minimo && criterios.every((c) => c.atingeMinimo),
  }
}

function consolidacao(parcial: Partial<ConsolidacaoDaProposta> = {}): ConsolidacaoDaProposta {
  const avaliadores = parcial.avaliadores ?? [1, 2, 3].map((n) => avaliador(n, 'FINALIZADA'))
  return {
    rubrica,
    minimoDeAvaliacoes: 1,
    maximoDeAvaliacoes: 7,
    avaliadores,
    finalizadas: avaliadores.filter((a) => a.situacao === 'FINALIZADA').length,
    pendentes: avaliadores.filter((a) => a.situacao !== 'FINALIZADA').length,
    consolidado: consolidado(4),
    podeDecidir: true,
    impedimento: null,
    decisao: null,
    ...parcial,
  }
}

const decisaoRegistrada: DecisaoRegistrada = {
  resultado: 'NAO_SELECIONADA',
  justificativa: 'Mercado restrito.',
  pontuacaoTotal: 4,
  mediasPorCriterio: {},
  atendeMinimos: true,
  avaliacoesUtilizadas: ['x1', 'x2', 'x3'],
  decididoPor: { id: 'u2', nome: 'Marta Andrade' },
  decididoEm: '2026-11-13T18:00:00.000Z',
}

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

/** Simula a API; registrar a decisão muda o status e a consolidação. */
function simularApi(status: StatusProposta, dados: ConsolidacaoDaProposta | null = consolidacao()) {
  const estado = { status, dados }
  apiGet.mockImplementation(async (url: string) => {
    if (url === '/auth/me') return { data: { user: gestora } }
    if (url === '/propostas/formulario') return { data: [] }
    if (url === '/propostas/p1') return { data: proposta(estado.status) }
    if (url === '/propostas/p1/historico') return { data: [] }
    if (url === '/propostas/p1/triagem') return { data: { baseTecnologica: 'IoT', triagens: [] } }
    if (url === '/propostas/p1/avaliadores') return { data: { editavel: false, minimo: 1, maximo: 7, avaliadores: [] } }
    if (url === '/avaliadores') return { data: [] }
    if (url === '/propostas/p1/consolidacao') {
      if (!estado.dados) throw new Error('falha')
      return { data: estado.dados }
    }
    if (url === '/propostas/p1/status') {
      return { data: { id: 'p1', titulo: 'x', status: estado.status, etapa: 'AVALIACAO', etapas: [], justificativa: null, atualizadoEm: '2026-11-12T15:00:00.000Z' } }
    }
    throw new Error(`rota inesperada: ${url}`)
  })
  apiPost.mockImplementation(async (url: string, corpo?: unknown) => {
    if (url === '/propostas/p1/resultado/publicacao') {
      estado.status = 'RESULTADO_PUBLICADO'
      return { data: undefined }
    }
    const { decisao, justificativa } = corpo as { decisao: DecisaoRegistrada['resultado']; justificativa: string | null }
    const registrada = { ...decisaoRegistrada, resultado: decisao, justificativa }
    estado.status = 'DECISAO_REGISTRADA'
    estado.dados = consolidacao({ ...estado.dados, podeDecidir: false, impedimento: 'A decisão desta proposta já foi registrada.', decisao: registrada })
    return { data: registrada }
  })
  return estado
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
const cartao = () => screen.findByRole('region', { name: 'Consolidação das avaliações' })

it('gestor publica a decisão registrada após confirmação', async () => {
  vi.clearAllMocks()
  simularApi('DECISAO_REGISTRADA', consolidacao({ podeDecidir: false, decisao: decisaoRegistrada }))
  const usuario = abrir()
  const regiao = within(await cartao())
  await usuario.click(regiao.getByRole('button', { name: 'Publicar resultado' }))
  expect(apiPost).not.toHaveBeenCalled()
  await usuario.click(regiao.getByRole('button', { name: 'Confirmar publicação' }))
  expect(apiPost).toHaveBeenCalledWith('/propostas/p1/resultado/publicacao')
  expect(await screen.findByText('Resultado disponível para o empreendedor.')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Publicar resultado' })).not.toBeInTheDocument()
})
const textoDasLinhas = (tabela: HTMLElement) =>
  within(tabela).getAllByRole('row').map((linha) => [...linha.querySelectorAll('th, td')].map((c) => c.textContent))

describe('Consolidação das avaliações (gestor)', () => {
  beforeEach(() => vi.clearAllMocks())

  it('mostra notas por avaliador, médias, mínimos e pareceres', async () => {
    simularApi('EM_AVALIACAO', consolidacao({
      avaliadores: [avaliador(1, 'FINALIZADA', 5), avaliador(2, 'FINALIZADA', 4), avaliador(3, 'FINALIZADA', 3)],
    }))
    abrir()

    const regiao = await cartao()
    expect(within(regiao).getByText(/3 de 3 avaliações finalizadas/i)).toBeInTheDocument()
    const linhas = textoDasLinhas(within(regiao).getByRole('table'))
    expect(linhas[0]).toEqual(['Avaliador', 'Situação', ...CRITERIOS.map(([, nome]) => nome), 'Total'])
    expect(linhas[1]).toEqual(['Avaliador 1', 'Finalizada', '5', '5', '5', '5', '5', '5'])
    expect(linhas[3]).toEqual(['Avaliador 3', 'Finalizada', '3', '3', '3', '3', '3', '3'])
    expect(linhas[4]).toEqual(['Média consolidada', '4', '4', '4', '4', '4', '4'])
    expect(linhas[5]).toEqual(['Mínimo exigido (50%)', '2,5', '2,5', '2,5', '2,5', '2,5', '2,5'])
    expect(within(regiao).getByText(/atinge a pontuação mínima/i)).toBeInTheDocument()

    const pareceres = within(regiao).getByRole('list', { name: 'Pareceres dos avaliadores' })
    expect(within(pareceres).getAllByRole('listitem')).toHaveLength(3)
    expect(within(pareceres).getByText('Parecer do avaliador 2.')).toBeInTheDocument()
  })

  it('avaliação pendente aparece sem notas e impede a decisão', async () => {
    simularApi('EM_AVALIACAO', consolidacao({
      avaliadores: [avaliador(1, 'FINALIZADA'), avaliador(2, 'FINALIZADA'), avaliador(3, 'FINALIZADA'), avaliador(4, 'RASCUNHO'), avaliador(5, 'NAO_INICIADA')],
      podeDecidir: false,
      impedimento: 'Há 2 avaliadores designados que ainda não enviaram a avaliação.',
    }))
    abrir()

    const regiao = await cartao()
    expect(within(regiao).getByText(/3 de 5 avaliações finalizadas\. 2 pendentes\./i)).toBeInTheDocument()
    const linhas = textoDasLinhas(within(regiao).getByRole('table'))
    expect(linhas[4]).toEqual(['Avaliador 4', 'Em rascunho', '—', '—', '—', '—', '—', '—'])
    expect(linhas[5]).toEqual(['Avaliador 5', 'Não iniciada', '—', '—', '—', '—', '—', '—'])
    expect(within(regiao).getByText(/ainda não enviaram a avaliação/i)).toBeInTheDocument()
    expect(within(regiao).queryByRole('button', { name: 'Registrar decisão' })).not.toBeInTheDocument()
    expect(within(regiao).queryByRole('radio')).not.toBeInTheDocument()
    expect(within(within(regiao).getByRole('list', { name: 'Pareceres dos avaliadores' })).getAllByRole('listitem')).toHaveLength(3)
  })

  it('sem avaliações finalizadas mostra o impedimento e nenhuma média', async () => {
    simularApi('EM_AVALIACAO', consolidacao({
      avaliadores: [],
      consolidado: null,
      podeDecidir: false,
      impedimento: 'A decisão exige de 1 a 7 avaliações finalizadas; a proposta tem 0.',
    }))
    abrir()

    const regiao = await cartao()
    expect(within(regiao).getByText(/nenhum avaliador designado/i)).toBeInTheDocument()
    expect(within(regiao).getByText(/de 1 a 7 avaliações finalizadas/i)).toBeInTheDocument()
    expect(within(regiao).queryByRole('table')).not.toBeInTheDocument()
    expect(within(regiao).queryByRole('button')).not.toBeInTheDocument()
  })

  it('registra a seleção depois da confirmação e passa a mostrar a decisão', async () => {
    simularApi('EM_AVALIACAO')
    const usuario = abrir()

    const regiao = await cartao()
    const registrar = within(regiao).getByRole('button', { name: 'Registrar decisão' })
    expect(registrar).toBeDisabled()
    await usuario.click(within(regiao).getByRole('radio', { name: /^Selecionada/ }))
    await usuario.click(registrar)
    expect(apiPost).not.toHaveBeenCalled()
    expect(within(regiao).getByText(/confirma a decisão “selecionada”/i)).toBeInTheDocument()
    await usuario.click(within(regiao).getByRole('button', { name: 'Confirmar decisão' }))

    expect(apiPost).toHaveBeenCalledWith('/propostas/p1/decisao', { decisao: 'SELECIONADA', justificativa: null })
    expect(await within(await cartao()).findByText(/decisão registrada: selecionada/i)).toBeInTheDocument()
    const depois = await cartao()
    expect(within(depois).getByText(/só vê a decisão depois da publicação/i)).toBeInTheDocument()
    expect(within(depois).queryByRole('radio')).not.toBeInTheDocument()
    expect(within(depois).getByRole('button', { name: 'Publicar resultado' })).toBeInTheDocument()
  })

  it('não seleção exige justificativa', async () => {
    simularApi('EM_AVALIACAO')
    const usuario = abrir()

    const regiao = await cartao()
    await usuario.click(within(regiao).getByRole('radio', { name: /^Não selecionada/ }))
    const registrar = within(regiao).getByRole('button', { name: 'Registrar decisão' })
    expect(registrar).toBeDisabled()
    await usuario.type(within(regiao).getByLabelText(/^Justificativa/), '   ')
    expect(registrar).toBeDisabled()
    await usuario.type(within(regiao).getByLabelText(/^Justificativa/), 'Mercado restrito. ')
    await usuario.click(registrar)
    await usuario.click(within(regiao).getByRole('button', { name: 'Confirmar decisão' }))

    expect(apiPost).toHaveBeenCalledWith('/propostas/p1/decisao', { decisao: 'NAO_SELECIONADA', justificativa: 'Mercado restrito.' })
    expect(await within(await cartao()).findByText(/justificativa: mercado restrito\./i)).toBeInTheDocument()
  })

  it('mudar a decisão ou o texto cancela a confirmação pendente', async () => {
    simularApi('EM_AVALIACAO')
    const usuario = abrir()

    const regiao = await cartao()
    await usuario.click(within(regiao).getByRole('radio', { name: /^Selecionada/ }))
    await usuario.click(within(regiao).getByRole('button', { name: 'Registrar decisão' }))
    await usuario.click(within(regiao).getByRole('radio', { name: /^Não selecionada/ }))
    expect(within(regiao).queryByRole('button', { name: 'Confirmar decisão' })).not.toBeInTheDocument()
    expect(within(regiao).getByRole('button', { name: 'Registrar decisão' })).toBeDisabled()
    expect(apiPost).not.toHaveBeenCalled()
  })

  it('abaixo do mínimo: aponta o critério e não deixa selecionar', async () => {
    simularApi('EM_AVALIACAO', consolidacao({ consolidado: consolidado(5, 2.33) }))
    abrir()

    const regiao = await cartao()
    const aviso = within(regiao).getByText(/não atinge a pontuação mínima e não pode ser selecionada/i)
    expect(within(aviso).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Equipe: 2,33 de 5'])
    expect(within(regiao).getByRole('radio', { name: /^Selecionada/ })).toBeDisabled()
    expect(within(regiao).getByText(/indisponível: a proposta não atinge a pontuação mínima/i)).toBeInTheDocument()
    expect(within(regiao).getByRole('radio', { name: /^Não selecionada/ })).toBeEnabled()
    expect(within(within(regiao).getByRole('table')).getByText('2,33').closest('td')).toHaveTextContent('abaixo do mínimo')
  })

  it('exatamente 50% permite selecionar', async () => {
    simularApi('EM_AVALIACAO', consolidacao({ consolidado: consolidado(2.5) }))
    abrir()

    const regiao = await cartao()
    expect(within(regiao).getByText(/atinge a pontuação mínima: pelo menos 50%/i)).toBeInTheDocument()
    expect(within(regiao).getByRole('radio', { name: /^Selecionada/ })).toBeEnabled()
  })

  it('exibe o percentual configurado no edital e bloqueia a seleção abaixo dele', async () => {
    simularApi('EM_AVALIACAO', consolidacao({ consolidado: consolidado(3, 3, 3.75) }))
    abrir()

    const regiao = await cartao()
    expect(within(regiao).getByRole('rowheader', { name: 'Mínimo exigido (75%)' })).toBeInTheDocument()
    expect(within(regiao).getByText(/Abaixo de 75%/i)).toBeInTheDocument()
    expect(within(regiao).getByRole('radio', { name: /^Selecionada/ })).toBeDisabled()
  })

  it('mostra o erro da API e consulta a situação de novo', async () => {
    simularApi('EM_AVALIACAO')
    apiPost.mockRejectedValue({
      isAxiosError: true,
      response: { status: 409, data: { message: 'A decisão desta proposta já foi registrada.' } },
    })
    const usuario = abrir()

    const regiao = await cartao()
    await usuario.click(within(regiao).getByRole('radio', { name: /^Selecionada/ }))
    await usuario.click(within(regiao).getByRole('button', { name: 'Registrar decisão' }))
    const antes = apiGet.mock.calls.filter(([url]) => url === '/propostas/p1/consolidacao').length
    await usuario.click(within(regiao).getByRole('button', { name: 'Confirmar decisão' }))

    expect(await within(await cartao()).findByRole('alert')).toHaveTextContent(/já foi registrada/i)
    expect(apiGet.mock.calls.filter(([url]) => url === '/propostas/p1/consolidacao').length).toBeGreaterThan(antes)
  })

  it('proposta já decidida mostra a decisão registrada, sem formulário', async () => {
    simularApi('DECISAO_REGISTRADA', consolidacao({ podeDecidir: false, impedimento: 'A decisão desta proposta já foi registrada.', decisao: decisaoRegistrada }))
    abrir()

    const regiao = await cartao()
    expect(within(regiao).getByText(/decisão registrada: não selecionada/i)).toBeInTheDocument()
    expect(within(regiao).getByText(/pontuação consolidada 4, com base em 3 avaliações\. registrada por marta andrade/i)).toBeInTheDocument()
    expect(within(regiao).getByText(/justificativa: mercado restrito\./i)).toBeInTheDocument()
    expect(within(regiao).getByRole('button', { name: 'Publicar resultado' })).toBeInTheDocument()
    // O impedimento "já foi registrada" não se repete como alerta.
    expect(within(regiao).queryByText('A decisão desta proposta já foi registrada.')).not.toBeInTheDocument()
  })

  it('proposta que não chegou à avaliação não mostra o cartão', async () => {
    simularApi('EM_TRIAGEM', consolidacao({ avaliadores: [], consolidado: null, podeDecidir: false, impedimento: 'A proposta não está em avaliação.' }))
    abrir()

    expect(await screen.findByRole('region', { name: 'Triagem' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Consolidação das avaliações' })).not.toBeInTheDocument()
  })

  it('se a consulta falhar, o restante da proposta continua na tela', async () => {
    simularApi('EM_AVALIACAO', null)
    abrir()

    expect(await screen.findByRole('heading', { name: 'Irrigação inteligente' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Consolidação das avaliações' })).not.toBeInTheDocument()
  })
})
