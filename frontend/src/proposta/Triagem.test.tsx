import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { criarQueryClient } from '../queryClient'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../api'
import App from '../App'
import type { AuthUser } from '../auth'
import type { Proposta, SecaoDoFormulario, StatusProposta, TriagemRegistrada } from './propostas'

vi.mock('../api', () => ({
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), defaults: {} },
  getHealth: vi.fn(),
}))
const apiGet = vi.mocked(api.get)
const apiPost = vi.mocked(api.post)
const apiPatch = vi.mocked(api.patch)

const gestora: AuthUser = { id: 'u2', email: 'marta@exemplo.com', name: 'Marta Andrade', role: 'GESTOR' }
const formulario: SecaoDoFormulario[] = [
  {
    id: 'negocio',
    titulo: 'O Negócio',
    campos: [{ id: 'resumoExecutivo', rotulo: 'Resumo executivo', tipo: 'longo', obrigatorio: true, limite: 20000 }],
  },
]

function proposta(status: StatusProposta): Proposta {
  return {
    id: 'p1',
    manifestacaoId: 'm1',
    titulo: 'Irrigação inteligente',
    status,
    // A API marca como editável para o dono; o gestor nunca edita.
    editavel: status === 'PENDENTE_CORRECAO',
    edital: { id: 'e1', numeroEdital: '001/2026', titulo: 'Edital de Incubação' },
    criadoEm: '2026-11-11T12:00:00.000Z',
    submetidoEm: '2026-11-12T15:00:00.000Z',
    atualizadoEm: '2026-11-12T15:00:00.000Z',
    resumoExecutivo: 'Resumo da proposta',
    potencialPoluidor: 'BAIXO',
    respostas: {},
    documentos: [
      {
        id: 'd1',
        tipoDocumento: 'DOCUMENTO_PESSOAL',
        versao: 1,
        nomeArquivo: 'rg.pdf',
        mimeType: 'application/pdf',
        tamanhoBytes: 2048,
        enviadoEm: '2026-11-12T14:00:00.000Z',
      },
    ],
  }
}

/** Simula a API; `estado.status` muda quando a triagem é iniciada ou decidida. */
function simularApi(status: StatusProposta, triagens: TriagemRegistrada[] = []) {
  const estado = { status }
  apiGet.mockImplementation(async (url: string) => {
    if (url === '/auth/me') return { data: { user: gestora } }
    if (url === '/propostas/formulario') return { data: formulario }
    if (url === '/propostas/p1') return { data: proposta(estado.status) }
    if (url === '/propostas/p1/historico') return { data: [] }
    if (url === '/propostas/p1/triagem') {
      return {
        data: {
          baseTecnologica: 'Sensores IoT de umidade',
          exigencias: [
            { tipoDocumento: 'PLANO_DE_NEGOCIO', rotulo: 'Plano de negócio', obrigatorio: true, atendida: false, documento: null, comPendencia: false },
            {
              tipoDocumento: 'DOCUMENTO_PESSOAL',
              rotulo: 'Documento pessoal',
              obrigatorio: true,
              atendida: true,
              documento: { id: 'd1', nomeArquivo: 'rg.pdf', versao: 1, enviadoEm: '2026-11-12T14:00:00.000Z' },
              comPendencia: estado.status === 'PENDENTE_CORRECAO',
            },
          ],
          triagens,
        },
      }
    }
    if (url === '/propostas/p1/pendencias') return { data: triagens.flatMap((triagem) => triagem.pendencias) }
    if (url === '/propostas/p1/avaliadores') {
      return { data: { editavel: estado.status === 'EM_AVALIACAO', minimo: 1, maximo: 7, avaliadores: [] } }
    }
    if (url === '/avaliadores') return { data: [] }
    if (url === '/propostas/p1/status') {
      return {
        data: {
          id: 'p1',
          titulo: 'Irrigação inteligente',
          status: estado.status,
          etapa: 'TRIAGEM',
          etapas: [{ id: 'TRIAGEM', rotulo: 'Triagem', situacao: 'ATUAL' }],
          justificativa: null,
          atualizadoEm: '2026-11-12T15:00:00.000Z',
        },
      }
    }
    throw new Error(`rota inesperada: ${url}`)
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

const cartao = () => screen.findByRole('region', { name: 'Triagem' })

describe('Triagem (gestor)', () => {
  beforeEach(() => vi.clearAllMocks())

  it('o gestor vê os dados e os documentos da proposta, sem edição', async () => {
    simularApi('SUBMETIDO')
    abrir()

    expect(await screen.findByText('Resumo da proposta')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Baixar Documento pessoal' })).toBeInTheDocument()
    expect(within(await cartao()).getByText('Sensores IoT de umidade')).toBeInTheDocument()
    const checklist = within(await cartao()).getByRole('list', { name: 'Exigências documentais' })
    expect(within(checklist).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'Plano de negócio (obrigatório): não enviado',
      'Documento pessoal (obrigatório): enviado — rg.pdf, versão 1',
    ])
    expect(screen.queryByLabelText(/arquivo:/i)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /salvar rascunho/i })).not.toBeInTheDocument()
    expect(screen.queryByText(/agora ela segue para a triagem/i)).not.toBeInTheDocument()
  })

  it('proposta enviada: iniciar a triagem abre o formulário de decisão', async () => {
    const estado = simularApi('SUBMETIDO')
    apiPost.mockImplementation(async () => {
      estado.status = 'EM_TRIAGEM'
      return { data: {} }
    })
    const usuario = abrir()

    const triagem = await cartao()
    expect(within(triagem).queryByRole('radio')).not.toBeInTheDocument()
    await usuario.click(within(triagem).getByRole('button', { name: 'Iniciar triagem' }))

    expect(apiPost).toHaveBeenCalledWith('/propostas/p1/triagem/inicio')
    expect(await screen.findByRole('radio', { name: /aprovar/i })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Iniciar triagem' })).not.toBeInTheDocument()
  })

  it('aprovar: exige a conferência da base tecnológica, pede confirmação e registra', async () => {
    const estado = simularApi('EM_TRIAGEM')
    apiPost.mockImplementation(async () => {
      estado.status = 'EM_AVALIACAO'
      return { data: {} }
    })
    const usuario = abrir()

    const registrar = await screen.findByRole('button', { name: 'Registrar decisão' })
    expect(registrar).toBeDisabled()
    await usuario.click(screen.getByRole('radio', { name: /aprovar/i }))
    expect(registrar).toBeDisabled()
    await usuario.click(screen.getByRole('radio', { name: 'Sim' }))
    await usuario.click(registrar)
    expect(apiPost).not.toHaveBeenCalled()
    await usuario.click(screen.getByRole('button', { name: 'Confirmar decisão' }))

    expect(apiPost).toHaveBeenCalledWith('/propostas/p1/triagem', {
      decisao: 'APROVADA',
      elegivelBaseTecnologica: true,
      justificativa: null,
    })
    expect(await screen.findByText('Em avaliação')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Registrar decisão' })).not.toBeInTheDocument()
  })

  it.each([
    ['Solicitar correção', 'AJUSTE_SOLICITADO'],
    ['Reprovar', 'REPROVADA'],
  ])('%s exige justificativa', async (rotulo, decisao) => {
    simularApi('EM_TRIAGEM')
    apiPost.mockResolvedValue({ data: {} })
    const usuario = abrir()

    await usuario.click(await screen.findByRole('radio', { name: 'Sim' }))
    await usuario.click(screen.getByRole('radio', { name: new RegExp(rotulo, 'i') }))
    const registrar = screen.getByRole('button', { name: 'Registrar decisão' })
    expect(registrar).toBeDisabled()
    await usuario.type(screen.getByLabelText(/justificativa/i), '   ')
    expect(registrar).toBeDisabled()

    await usuario.type(screen.getByLabelText(/justificativa/i), 'Documento pessoal ilegível.')
    const pendencias =
      decisao === 'AJUSTE_SOLICITADO'
        ? [
            { tipoDocumento: 'DOCUMENTO_PESSOAL', descricao: 'Reenviar em boa resolução.' },
            { campo: 'resumoExecutivo', descricao: 'Detalhar o mercado.' },
          ]
        : undefined
    if (pendencias) {
      // Solicitar correção exige ao menos uma pendência apontada.
      expect(registrar).toBeDisabled()
      const adicionar = screen.getByRole('button', { name: 'Adicionar pendência' })
      expect(adicionar).toBeDisabled()
      await usuario.selectOptions(screen.getByLabelText('Campo ou documento'), 'doc:DOCUMENTO_PESSOAL')
      await usuario.type(screen.getByLabelText('O que corrigir'), 'Reenviar em boa resolução.')
      await usuario.click(adicionar)
      await usuario.selectOptions(screen.getByLabelText('Campo ou documento'), 'campo:resumoExecutivo')
      await usuario.type(screen.getByLabelText('O que corrigir'), 'Detalhar o mercado.')
      await usuario.click(adicionar)
      await usuario.selectOptions(screen.getByLabelText('Campo ou documento'), 'doc:OUTRO')
      await usuario.type(screen.getByLabelText('O que corrigir'), 'Engano')
      await usuario.click(adicionar)
      await usuario.click(screen.getByRole('button', { name: 'Remover a pendência de Outro documento' }))
      const lista = screen.getByRole('list', { name: 'Pendências a registrar' })
      expect(within(lista).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
        'Documento pessoalReenviar em boa resolução.Remover',
        'Resumo executivo (O Negócio)Detalhar o mercado.Remover',
      ])
    } else {
      expect(screen.queryByLabelText('Campo ou documento')).not.toBeInTheDocument()
    }
    await usuario.click(registrar)
    await usuario.click(screen.getByRole('button', { name: 'Confirmar decisão' }))
    expect(apiPost).toHaveBeenCalledWith('/propostas/p1/triagem', {
      decisao,
      elegivelBaseTecnologica: true,
      justificativa: 'Documento pessoal ilegível.',
      ...(pendencias ? { pendencias } : {}),
    })
  })

  it('proposta que não é de base tecnológica não pode ser aprovada', async () => {
    simularApi('EM_TRIAGEM')
    const usuario = abrir()

    await usuario.click(await screen.findByRole('radio', { name: /aprovar/i }))
    await usuario.click(screen.getByRole('radio', { name: 'Não' }))

    const aprovar = screen.getByRole('radio', { name: /aprovar/i })
    expect(aprovar).toBeDisabled()
    expect(aprovar).not.toBeChecked()
    expect(screen.getByText(/indisponível: a proposta não é de base tecnológica/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Registrar decisão' })).toBeDisabled()
  })

  it('mostra o erro da API e recarrega a situação quando a decisão é recusada', async () => {
    simularApi('EM_TRIAGEM')
    apiPost.mockRejectedValue({
      isAxiosError: true,
      response: { status: 409, data: { message: 'Transição de EM_AVALIACAO para EM_AVALIACAO não é permitida.' } },
    })
    const usuario = abrir()

    await usuario.click(await screen.findByRole('radio', { name: 'Sim' }))
    await usuario.click(screen.getByRole('radio', { name: /aprovar/i }))
    await usuario.click(screen.getByRole('button', { name: 'Registrar decisão' }))
    await usuario.click(screen.getByRole('button', { name: 'Confirmar decisão' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/não é permitida/i)
  })

  it('lista as triagens já registradas e, com ajuste pendente, não oferece formulário', async () => {
    simularApi('PENDENTE_CORRECAO', [
      {
        id: 't1',
        decisao: 'AJUSTE_SOLICITADO',
        elegivelBaseTecnologica: true,
        justificativa: 'Reenviar o documento pessoal.',
        realizadaEm: '2026-11-13T15:00:00.000Z',
        gestor: { id: 'u2', nome: 'Marta Andrade' },
        pendencias: [
          {
            id: 'pe1',
            campo: null,
            tipoDocumento: 'DOCUMENTO_PESSOAL',
            item: 'Documento pessoal',
            descricao: 'Reenviar em boa resolução.',
            criadaEm: '2026-11-13T15:00:00.000Z',
            resolvidaEm: null,
          },
        ],
      },
    ])
    abrir()

    const triagem = await cartao()
    const [item] = within(await within(triagem).findByRole('list', { name: 'Triagens registradas' })).getAllByRole('listitem')
    expect(item).toHaveTextContent('Correção solicitada')
    expect(item).toHaveTextContent('Marta Andrade · Base tecnológica: sim')
    expect(item).toHaveTextContent('Reenviar o documento pessoal.')
    expect(item).toHaveTextContent('Documento pessoal: Reenviar em boa resolução.')
    expect(within(triagem).getByText(/com pendência em aberto/i)).toBeInTheDocument()
    expect(within(triagem).getByText(/aguardando o empreendedor corrigir/i)).toBeInTheDocument()
    // Para o dono a proposta estaria editável; para o gestor, nunca.
    expect(screen.queryByRole('button', { name: /salvar rascunho|reenviar proposta/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('radio')).not.toBeInTheDocument()
    expect(apiPatch).not.toHaveBeenCalled()
  })
})
