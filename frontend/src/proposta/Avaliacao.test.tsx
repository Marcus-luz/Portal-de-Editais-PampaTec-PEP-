import { QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { criarQueryClient } from '../queryClient'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../api'
import App from '../App'
import type { AuthUser } from '../auth'
import type { AvaliacaoRegistrada, FormularioDeAvaliacao, Proposta, StatusProposta } from './propostas'

vi.mock('../api', () => ({
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn(), defaults: {} },
  getHealth: vi.fn(),
}))
const apiGet = vi.mocked(api.get)
const apiPost = vi.mocked(api.post)
const apiPut = vi.mocked(api.put)

const avaliadora: AuthUser = { id: 'u3', email: 'ana@exemplo.com', name: 'Ana Souza', role: 'AVALIADOR' }
const CRITERIOS = [
  ['inovacao', 'Inovação e Diferencial'],
  ['modeloNegocio', 'Modelo de Negócio'],
  ['equipe', 'Equipe'],
  ['impacto', 'Impacto e Sustentabilidade'],
  ['viabilidade', 'Viabilidade de Mercado'],
] as const
const rubrica: FormularioDeAvaliacao['rubrica'] = {
  id: 'pampatec-mvp-v1',
  nome: 'Rubrica',
  pontuacaoMaxima: 5,
  criterios: CRITERIOS.map(([id, nome]) => ({ id, nome, descricao: `Descrição de ${nome}.`, peso: 0.2, notaMinima: 0, notaMaxima: 5 })),
}
const NOTAS = { inovacao: 5, modeloNegocio: 3, equipe: 4, impacto: 4, viabilidade: 4 }
const enviada: AvaliacaoRegistrada = {
  id: 'a1',
  rubricaId: 'pampatec-mvp-v1',
  notas: NOTAS,
  pontuacaoTotal: 4,
  parecer: 'Proposta consistente.',
  finalizada: true,
  avaliadoEm: '2026-11-14T15:00:00.000Z',
  atualizadoEm: '2026-11-14T15:00:00.000Z',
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

/** Simula a API; `estado.avaliacao` muda quando a avaliação é enviada. */
function simularApi(status: StatusProposta, avaliacao: AvaliacaoRegistrada | null = null) {
  const estado = { avaliacao }
  apiGet.mockImplementation(async (url: string) => {
    if (url === '/auth/me') return { data: { user: avaliadora } }
    if (url === '/propostas/formulario') return { data: [] }
    if (url === '/propostas/p1') return { data: proposta(status) }
    if (url === '/propostas/p1/avaliacao') {
      return { data: { rubrica, avaliacao: estado.avaliacao, podeAvaliar: status === 'EM_AVALIACAO' && !estado.avaliacao?.finalizada } }
    }
    throw new Error(`rota inesperada: ${url}`)
  })
  apiPost.mockImplementation(async () => {
    estado.avaliacao = enviada
    return { data: enviada }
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
const cartao = () => screen.findByRole('region', { name: 'Avaliação' })
const linhas = (tabela: HTMLElement) =>
  within(tabela).getAllByRole('row').slice(1, -1).map((linha) => within(linha).getAllByRole('cell').map((c) => c.textContent))

describe('Avaliação (avaliador)', () => {
  beforeEach(() => vi.clearAllMocks())

  it('mostra os critérios da rubrica vindos da API, com peso e limites', async () => {
    simularApi('EM_AVALIACAO')
    abrir()

    const avaliacao = await cartao()
    const tabela = within(avaliacao).getByRole('table')
    expect(within(tabela).getAllByRole('rowheader').slice(0, 5).map((th) => th.textContent)).toEqual(
      CRITERIOS.map(([, nome]) => `${nome}Descrição de ${nome}.`),
    )
    expect(linhas(tabela).every(([peso, , pontuacao]) => peso === '20%' && pontuacao === '— / 1,00')).toBe(true)
    const nota = within(tabela).getByRole('combobox', { name: 'Nota de Equipe' })
    expect(within(nota).getAllByRole('option').map((o) => o.textContent)).toEqual(['—', '0', '1', '2', '3', '4', '5'])
    expect(nota).toHaveAccessibleDescription('Descrição de Equipe.')
    expect(within(tabela).getByText('— / 5,00')).toBeInTheDocument()
  })

  it('só permite enviar com todas as notas e o parecer; calcula a pontuação na tela', async () => {
    simularApi('EM_AVALIACAO')
    const usuario = abrir()

    const avaliacao = await cartao()
    const enviar = within(avaliacao).getByRole('button', { name: 'Enviar avaliação' })
    expect(enviar).toBeDisabled()
    expect(within(avaliacao).getByText(/preencha o parecer descritivo/i)).toBeInTheDocument()
    for (const [id, nome] of CRITERIOS.slice(0, 4)) {
      await usuario.selectOptions(within(avaliacao).getByRole('combobox', { name: `Nota de ${nome}` }), String(NOTAS[id]))
    }
    await usuario.type(within(avaliacao).getByLabelText(/parecer descritivo/i), 'Proposta consistente.')
    // Falta um critério: ainda não envia, e o total não aparece.
    expect(enviar).toBeDisabled()
    expect(within(avaliacao).getByText('Informe a nota de: Viabilidade de Mercado.')).toBeInTheDocument()
    expect(within(avaliacao).getByText('— / 5,00')).toBeInTheDocument()

    await usuario.selectOptions(within(avaliacao).getByRole('combobox', { name: 'Nota de Viabilidade de Mercado' }), '4')
    expect(linhas(within(avaliacao).getByRole('table')).map(([, , pontuacao]) => pontuacao)).toEqual([
      '1,00 / 1,00', '0,60 / 1,00', '0,80 / 1,00', '0,80 / 1,00', '0,80 / 1,00',
    ])
    expect(within(avaliacao).getByText('4,00 / 5,00')).toBeInTheDocument()
    expect(enviar).toBeEnabled()
    expect(within(avaliacao).queryByText(/informe a nota de/i)).not.toBeInTheDocument()
    expect(within(avaliacao).getByText(/21\/2000 caracteres/)).toBeInTheDocument()
  })

  it('pede confirmação, envia as notas como número e passa a mostrar só para leitura', async () => {
    simularApi('EM_AVALIACAO')
    const usuario = abrir()

    const avaliacao = await cartao()
    for (const [id, nome] of CRITERIOS) {
      await usuario.selectOptions(within(avaliacao).getByRole('combobox', { name: `Nota de ${nome}` }), String(NOTAS[id]))
    }
    await usuario.type(within(avaliacao).getByLabelText(/parecer descritivo/i), '  Proposta consistente.  ')
    await usuario.click(within(avaliacao).getByRole('button', { name: 'Enviar avaliação' }))
    expect(apiPost).not.toHaveBeenCalled()
    await usuario.click(within(avaliacao).getByRole('button', { name: 'Confirmar envio' }))

    expect(apiPost).toHaveBeenCalledWith('/propostas/p1/avaliacao', { notas: NOTAS, parecer: 'Proposta consistente.' })
    expect(await within(avaliacao).findByText(/avaliação enviada em 14\/11\/2026/i)).toBeInTheDocument()
    expect(within(avaliacao).queryByRole('combobox')).not.toBeInTheDocument()
    expect(within(avaliacao).queryByRole('button')).not.toBeInTheDocument()
    expect(within(avaliacao).queryByLabelText(/parecer descritivo/i)).not.toBeInTheDocument()
  })

  it('avaliação já enviada aparece só para leitura, com notas, total e parecer', async () => {
    simularApi('DECISAO_REGISTRADA', enviada)
    abrir()

    const avaliacao = await cartao()
    expect(linhas(within(avaliacao).getByRole('table'))).toEqual([
      ['20%', '5', '1,00 / 1,00'],
      ['20%', '3', '0,60 / 1,00'],
      ['20%', '4', '0,80 / 1,00'],
      ['20%', '4', '0,80 / 1,00'],
      ['20%', '4', '0,80 / 1,00'],
    ])
    expect(within(avaliacao).getByText('4,00 / 5,00')).toBeInTheDocument()
    expect(within(avaliacao).getByText('Proposta consistente.')).toBeInTheDocument()
    expect(within(avaliacao).queryByRole('button')).not.toBeInTheDocument()
  })

  it('se uma consulta em segundo plano falhar, as notas e o parecer digitados continuam na tela', async () => {
    simularApi('EM_AVALIACAO')
    const usuario = abrir()
    const avaliacao = await cartao()
    await usuario.selectOptions(within(avaliacao).getByRole('combobox', { name: 'Nota de Equipe' }), '4')
    await usuario.type(within(avaliacao).getByLabelText(/parecer descritivo/i), 'Parecer ainda não salvo')

    // A sessão venceu (ou a API caiu) e a aba voltou ao foco: tudo é consultado de novo e falha.
    const consultasAntes = apiGet.mock.calls.length
    apiGet.mockRejectedValue({ isAxiosError: true, response: { status: 500, data: { message: 'Erro interno do servidor.' } } })
    act(() => { window.dispatchEvent(new Event('visibilitychange')) })
    await waitFor(() => expect(apiGet.mock.calls.length).toBeGreaterThan(consultasAntes))
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)))

    const depois = screen.getByRole('region', { name: 'Avaliação' })
    expect(within(depois).getByLabelText(/parecer descritivo/i)).toHaveValue('Parecer ainda não salvo')
    expect(within(depois).getByRole('combobox', { name: 'Nota de Equipe' })).toHaveValue('4')
  })

  it('mostra os erros da API e mantém o que foi preenchido', async () => {
    simularApi('EM_AVALIACAO')
    apiPost.mockRejectedValue({
      isAxiosError: true,
      response: { status: 400, data: { message: ['Informe a nota de "Equipe".', 'Escreva o parecer descritivo.'] } },
    })
    const usuario = abrir()

    const avaliacao = await cartao()
    for (const [id, nome] of CRITERIOS) {
      await usuario.selectOptions(within(avaliacao).getByRole('combobox', { name: `Nota de ${nome}` }), String(NOTAS[id]))
    }
    await usuario.type(within(avaliacao).getByLabelText(/parecer descritivo/i), 'Texto')
    await usuario.click(within(avaliacao).getByRole('button', { name: 'Enviar avaliação' }))
    await usuario.click(within(avaliacao).getByRole('button', { name: 'Confirmar envio' }))

    const alerta = await within(avaliacao).findByRole('alert')
    expect(within(alerta).getAllByRole('listitem')).toHaveLength(2)
    expect(within(avaliacao).getByRole('combobox', { name: 'Nota de Equipe' })).toHaveValue('4')
    expect(within(avaliacao).getByLabelText(/parecer descritivo/i)).toHaveValue('Texto')
  })

  describe('rascunho', () => {
    const rascunho: AvaliacaoRegistrada = {
      ...enviada,
      notas: { inovacao: 5, modeloNegocio: null, equipe: 0, impacto: null, viabilidade: null },
      pontuacaoTotal: null,
      parecer: 'Começo do parecer',
      finalizada: false,
      avaliadoEm: null,
      atualizadoEm: '2026-11-14T13:00:00.000Z',
    }

    it('salva o que está preenchido, mesmo incompleto, e só confirma depois da resposta', async () => {
      simularApi('EM_AVALIACAO')
      let responder: (valor: { data: AvaliacaoRegistrada }) => void = () => undefined
      apiPut.mockImplementation(() => new Promise((resolve) => { responder = resolve }))
      const usuario = abrir()

      const avaliacao = await cartao()
      expect(within(avaliacao).getByText('Não iniciada')).toBeInTheDocument()
      await usuario.selectOptions(within(avaliacao).getByRole('combobox', { name: 'Nota de Inovação e Diferencial' }), '5')
      await usuario.selectOptions(within(avaliacao).getByRole('combobox', { name: 'Nota de Equipe' }), '0')
      await usuario.type(within(avaliacao).getByLabelText(/parecer descritivo/i), '  Começo do parecer ')
      // Enviar continua bloqueado; salvar rascunho, não.
      expect(within(avaliacao).getByRole('button', { name: 'Enviar avaliação' })).toBeDisabled()
      await usuario.click(within(avaliacao).getByRole('button', { name: 'Salvar rascunho' }))

      expect(apiPut).toHaveBeenCalledWith('/propostas/p1/avaliacao', {
        notas: { inovacao: 5, equipe: 0 },
        parecer: 'Começo do parecer',
      })
      expect(apiPost).not.toHaveBeenCalled()
      expect(within(avaliacao).getByRole('button', { name: 'Salvando…' })).toBeDisabled()
      expect(within(avaliacao).queryByText(/rascunho salvo\. você pode continuar/i)).not.toBeInTheDocument()

      responder({ data: rascunho })
      expect(await within(avaliacao).findByText(/rascunho salvo\. você pode continuar/i)).toBeInTheDocument()
      expect(within(avaliacao).getByText(/rascunho salvo em 14\/11\/2026/i)).toBeInTheDocument()
      // O que foi preenchido continua na tela e editável.
      expect(within(avaliacao).getByRole('combobox', { name: 'Nota de Equipe' })).toHaveValue('0')
    })

    it('sair pelo menu e voltar mostra o rascunho salvo, não uma cópia antiga', async () => {
      simularApi('EM_AVALIACAO')
      // A API passa a devolver o rascunho depois de salvo, como a real.
      const estadoDaApi: { rascunho: AvaliacaoRegistrada | null } = { rascunho: null }
      const consultaOriginal = apiGet.getMockImplementation()!
      apiGet.mockImplementation(async (url: string, config?: unknown) => {
        if (url === '/avaliador/propostas') {
          return {
            data: [{ id: 'p1', titulo: 'Irrigação inteligente', edital: null, etapa: { id: 'AVALIACAO', rotulo: 'Avaliação' }, status: 'EM_AVALIACAO', designadoEm: '2026-11-13T15:00:00.000Z', avaliacao: 'RASCUNHO' }],
          }
        }
        if (url === '/editais') return { data: [] }
        if (url === '/propostas/p1/avaliacao') return { data: { rubrica, avaliacao: estadoDaApi.rascunho, podeAvaliar: true } }
        return consultaOriginal(url, config as never)
      })
      apiPut.mockImplementation(async () => {
        estadoDaApi.rascunho = rascunho
        return { data: rascunho }
      })
      const usuario = abrir()

      let avaliacao = await cartao()
      await usuario.selectOptions(within(avaliacao).getByRole('combobox', { name: 'Nota de Inovação e Diferencial' }), '5')
      await usuario.selectOptions(within(avaliacao).getByRole('combobox', { name: 'Nota de Equipe' }), '0')
      await usuario.type(within(avaliacao).getByLabelText(/parecer descritivo/i), 'Começo do parecer')
      await usuario.click(within(avaliacao).getByRole('button', { name: 'Salvar rascunho' }))
      await within(avaliacao).findByText(/rascunho salvo. você pode continuar/i)

      const menu = within(screen.getByRole('navigation', { name: 'Menu principal' }))
      await usuario.click(menu.getByRole('link', { name: 'Propostas atribuídas' }))
      expect(screen.queryByRole('region', { name: 'Avaliação' })).not.toBeInTheDocument()
      await usuario.click(await screen.findByRole('link', { name: 'Irrigação inteligente' }))

      avaliacao = await cartao()
      expect(await within(avaliacao).findByRole('combobox', { name: 'Nota de Inovação e Diferencial' })).toHaveValue('5')
      expect(within(avaliacao).getByRole('combobox', { name: 'Nota de Equipe' })).toHaveValue('0')
      expect(within(avaliacao).getByLabelText(/parecer descritivo/i)).toHaveValue('Começo do parecer')
      expect(within(avaliacao).getByText('Rascunho')).toBeInTheDocument()
    })

    it('permite salvar o formulário vazio', async () => {
      simularApi('EM_AVALIACAO')
      apiPut.mockResolvedValue({ data: { ...rascunho, notas: {}, parecer: null } })
      const usuario = abrir()

      await usuario.click(within(await cartao()).getByRole('button', { name: 'Salvar rascunho' }))
      expect(apiPut).toHaveBeenCalledWith('/propostas/p1/avaliacao', { notas: {}, parecer: null })
    })

    it('recupera o rascunho salvo ao abrir a tela, distinguindo-o de avaliação enviada', async () => {
      simularApi('EM_AVALIACAO', rascunho)
      abrir()

      const avaliacao = await cartao()
      expect(within(avaliacao).getByText('Rascunho')).toBeInTheDocument()
      expect(within(avaliacao).getByText(/rascunho salvo em 14\/11\/2026.*ainda não foi enviada/i)).toBeInTheDocument()
      expect(within(avaliacao).queryByText(/avaliação enviada em/i)).not.toBeInTheDocument()
      expect(within(avaliacao).getByRole('combobox', { name: 'Nota de Inovação e Diferencial' })).toHaveValue('5')
      expect(within(avaliacao).getByRole('combobox', { name: 'Nota de Equipe' })).toHaveValue('0')
      expect(within(avaliacao).getByRole('combobox', { name: 'Nota de Impacto e Sustentabilidade' })).toHaveValue('')
      expect(within(avaliacao).getByLabelText(/parecer descritivo/i)).toHaveValue('Começo do parecer')
      expect(within(avaliacao).getByRole('button', { name: 'Enviar avaliação' })).toBeDisabled()
    })

    it('falha ao salvar avisa que os dados podem não ter sido gravados e mantém o preenchimento', async () => {
      simularApi('EM_AVALIACAO')
      apiPut.mockRejectedValue(new Error('rede'))
      const usuario = abrir()

      const avaliacao = await cartao()
      await usuario.type(within(avaliacao).getByLabelText(/parecer descritivo/i), 'Texto digitado')
      await usuario.click(within(avaliacao).getByRole('button', { name: 'Salvar rascunho' }))

      expect(await within(avaliacao).findByRole('alert')).toHaveTextContent(/pode não ter sido gravado/i)
      expect(within(avaliacao).queryByText(/rascunho salvo/i)).not.toBeInTheDocument()
      expect(within(avaliacao).getByText('Não iniciada')).toBeInTheDocument()
      expect(within(avaliacao).getByLabelText(/parecer descritivo/i)).toHaveValue('Texto digitado')
    })

    it('mostra o erro de validação da API ao salvar', async () => {
      simularApi('EM_AVALIACAO')
      apiPut.mockRejectedValue({
        isAxiosError: true,
        response: { status: 409, data: { message: 'Você já enviou a avaliação desta proposta.' } },
      })
      const usuario = abrir()

      await usuario.click(within(await cartao()).getByRole('button', { name: 'Salvar rascunho' }))
      expect(await screen.findByRole('alert')).toHaveTextContent('Você já enviou a avaliação desta proposta.')
    })

    it('a partir do rascunho, completa e envia: o envio definitivo usa a rota de finalização', async () => {
      simularApi('EM_AVALIACAO', rascunho)
      const usuario = abrir()

      const avaliacao = await cartao()
      for (const [id, nome] of CRITERIOS) {
        await usuario.selectOptions(within(avaliacao).getByRole('combobox', { name: `Nota de ${nome}` }), String(NOTAS[id]))
      }
      await usuario.clear(within(avaliacao).getByLabelText(/parecer descritivo/i))
      await usuario.type(within(avaliacao).getByLabelText(/parecer descritivo/i), 'Proposta consistente.')
      await usuario.click(within(avaliacao).getByRole('button', { name: 'Enviar avaliação' }))
      await usuario.click(within(avaliacao).getByRole('button', { name: 'Confirmar envio' }))

      expect(apiPost).toHaveBeenCalledWith('/propostas/p1/avaliacao', { notas: NOTAS, parecer: 'Proposta consistente.' })
      expect(apiPut).not.toHaveBeenCalled()
      expect(await within(avaliacao).findByText(/avaliação enviada em/i)).toBeInTheDocument()
      expect(within(avaliacao).queryByRole('button', { name: 'Salvar rascunho' })).not.toBeInTheDocument()
    })

    it('avaliação enviada não oferece salvar rascunho', async () => {
      simularApi('EM_AVALIACAO', enviada)
      abrir()
      const avaliacao = await cartao()
      expect(await within(avaliacao).findByText(/avaliação enviada em/i)).toBeInTheDocument()
      expect(within(avaliacao).queryByRole('button')).not.toBeInTheDocument()
    })
  })

  it('proposta fora da avaliação e sem avaliação enviada não mostra o formulário', async () => {
    simularApi('DECISAO_REGISTRADA')
    abrir()

    const avaliacao = await cartao()
    expect(within(avaliacao).getByText(/não está em avaliação/i)).toBeInTheDocument()
    expect(within(avaliacao).queryByRole('table')).not.toBeInTheDocument()
    expect(within(avaliacao).queryByRole('button')).not.toBeInTheDocument()
  })
})
