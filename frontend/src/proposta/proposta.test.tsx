import { QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { criarQueryClient } from '../queryClient'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../api'
import App from '../App'
import type { AuthUser } from '../auth'
import type { EventoDoHistorico, Proposta, SecaoDoFormulario } from './propostas'

vi.mock('../api', () => ({
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), defaults: {} },
  getHealth: vi.fn(),
}))
const apiGet = vi.mocked(api.get)
const apiPost = vi.mocked(api.post)
const apiPatch = vi.mocked(api.patch)

const usuario: AuthUser = { id: 'u1', email: 'lucas@exemplo.com', name: 'Lucas Almeida', role: 'EMPREENDEDOR' }
const edital = { id: 'e1', numeroEdital: '001/2026', titulo: 'Edital de Incubação' }
const manifestacao = {
  id: 'm1',
  nomeEmpreendedor: 'Lucas Almeida',
  tituloProposta: 'Irrigação inteligente',
  baseTecnologica: 'Sensores IoT',
  editalId: 'e1',
  edital,
  status: 'MANIFESTACAO_REGISTRADA',
  criadoEm: '2026-11-11T12:00:00.000Z',
}
const rascunho: Proposta = {
  id: 'p1',
  manifestacaoId: 'm1',
  titulo: 'Irrigação inteligente',
  status: 'RASCUNHO',
  editavel: true,
  edital,
  criadoEm: '2026-11-11T12:00:00.000Z',
  submetidoEm: null,
  atualizadoEm: '2026-11-11T12:00:00.000Z',
  resumoExecutivo: 'Resumo já salvo',
  potencialPoluidor: null,
  respostas: { empreendedores: 'Lucas e Marina' },
  documentos: [],
}

/** Versão reduzida do formulário que a API entrega. */
const formulario: SecaoDoFormulario[] = [
  {
    id: 'contato',
    titulo: 'Contato',
    campos: [
      { id: 'titulo', rotulo: 'Empresa/Projeto', tipo: 'curto', obrigatorio: true, limite: 255 },
      { id: 'empreendedores', rotulo: 'Empreendedores', tipo: 'longo', obrigatorio: true, limite: 5000 },
    ],
  },
  {
    id: 'negocio',
    titulo: 'O Negócio',
    campos: [
      {
        id: 'resumoExecutivo',
        rotulo: 'Resumo executivo',
        ajuda: 'Problema, solução e mercado.',
        tipo: 'longo',
        obrigatorio: true,
        limite: 20000,
      },
      { id: 'propostaDeValor', rotulo: 'Proposta de valor', tipo: 'longo', obrigatorio: false, limite: 5000 },
    ],
  },
  {
    id: 'produto',
    titulo: 'Produto ou Serviço',
    campos: [
      {
        id: 'estagioDeEvolucao',
        rotulo: 'Estágio de evolução',
        tipo: 'escolha',
        obrigatorio: true,
        limite: 100,
        opcoes: [
          { valor: 'Ideia básica', rotulo: 'Ideia básica' },
          { valor: 'Clientes pagando', rotulo: 'Clientes pagando' },
        ],
        aceitaOutro: true,
      },
      {
        id: 'potencialPoluidor',
        rotulo: 'Potencial poluidor',
        tipo: 'escolha',
        obrigatorio: true,
        limite: 20,
        opcoes: [
          { valor: 'BAIXO', rotulo: 'Baixo' },
          { valor: 'MEDIO', rotulo: 'Médio' },
          { valor: 'ALTO', rotulo: 'Alto' },
        ],
      },
    ],
  },
]
const enviada: Proposta = {
  ...rascunho,
  status: 'SUBMETIDO',
  editavel: false,
  potencialPoluidor: 'BAIXO',
  submetidoEm: '2026-11-12T15:00:00.000Z',
  documentos: [
    {
      id: 'd1',
      tipoDocumento: 'PLANO_DE_NEGOCIO',
      versao: 2,
      nomeArquivo: 'plano.pdf',
      mimeType: 'application/pdf',
      tamanhoBytes: 2048,
      enviadoEm: '2026-11-12T14:00:00.000Z',
    },
  ],
}

interface Cenario {
  proposta?: Proposta
  cadastro?: object | null
  historico?: EventoDoHistorico[]
}

/** Simula as consultas da API; `proposta` ausente significa que ainda não foi criada. */
function simularApi({ proposta, cadastro = null, historico = [] }: Cenario = {}) {
  apiGet.mockImplementation(async (url: string) => {
    if (url === '/auth/me') return { data: { user: usuario } }
    if (url === '/manifestacoes/minhas') return { data: [manifestacao] }
    if (url === '/propostas/minhas') return { data: proposta ? [proposta] : [] }
    if (url === '/empreendedores/eu') return { data: { empreendedor: cadastro } }
    if (url === '/propostas/formulario') return { data: formulario }
    if (url === '/propostas/p1' && proposta) return { data: proposta }
    if (url === '/propostas/p1/resultado') {
      return { data: { resultado: 'SELECIONADA', justificativa: 'Atendeu aos critérios.', pontuacaoTotal: 4.2 } }
    }
    if (url === '/propostas/p1/historico') return { data: historico }
    if (url === '/propostas/p1/pendencias') {
      return {
        data: [
          { id: 'pe1', campo: 'segmentoDeClientes', tipoDocumento: null, item: 'Segmento de clientes (O Negócio)', descricao: 'Detalhar o público.', criadaEm: '2026-11-13T15:00:00.000Z', resolvidaEm: null },
          { id: 'pe0', campo: 'titulo', tipoDocumento: null, item: 'Empresa/Projeto (Contato)', descricao: 'Pendência antiga, já reenviada.', criadaEm: '2026-11-12T15:00:00.000Z', resolvidaEm: '2026-11-12T18:00:00.000Z' },
        ],
      }
    }
    if (url === '/propostas/p1/status' && proposta) {
      const etapaAtual = { SUBMETIDO: 1, EM_TRIAGEM: 1, PENDENTE_CORRECAO: 1, REPROVADO_TRIAGEM: 1, EM_AVALIACAO: 2, DECISAO_REGISTRADA: 3, RESULTADO_PUBLICADO: 3 }[
        proposta.status as string
      ] ?? 0
      return {
        data: {
          id: 'p1',
          titulo: proposta.titulo,
          status: proposta.status,
          etapa: 'TRIAGEM',
          etapas: ['Preenchimento', 'Triagem', 'Avaliação', 'Resultado'].map((rotulo, indice) => ({
            id: rotulo,
            rotulo,
            situacao: indice < etapaAtual ? 'CONCLUIDA' : indice === etapaAtual ? 'ATUAL' : 'PENDENTE',
          })),
          justificativa: historico.at(-1)?.justificativa ?? null,
          atualizadoEm: '2026-11-12T15:00:00.000Z',
        },
      }
    }
    throw new Error(`rota inesperada: ${url}`)
  })
}

function erroDaApi(status: number, message: string | string[]) {
  return { isAxiosError: true, response: { status, data: { message } } }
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

describe('Proposta', () => {
  beforeEach(() => vi.clearAllMocks())

  describe('Minhas Propostas', () => {
    it('manifestação sem proposta oferece o preenchimento', async () => {
      simularApi()
      abrir('/minhas-propostas')
      expect(await screen.findByRole('link', { name: /preencher proposta/i })).toHaveAttribute(
        'href',
        '/propostas/nova/m1',
      )
      expect(screen.getByText('Manifestação registrada')).toBeInTheDocument()
    })

    it('rascunho oferece a continuação do preenchimento', async () => {
      simularApi({ proposta: rascunho })
      abrir('/minhas-propostas')
      expect(await screen.findByRole('link', { name: /continuar preenchimento/i })).toHaveAttribute(
        'href',
        '/propostas/p1',
      )
      expect(screen.getByText('Rascunho')).toBeInTheDocument()
    })

    it('proposta enviada mostra o status e a data de envio', async () => {
      simularApi({ proposta: enviada })
      abrir('/minhas-propostas')
      expect(await screen.findByRole('link', { name: /ver proposta/i })).toHaveAttribute('href', '/propostas/p1')
      expect(screen.getByText('Enviada')).toBeInTheDocument()
      expect(screen.getByText('12/11/2026')).toBeInTheDocument()
    })
  })

  describe('Início do preenchimento', () => {
    it('na primeira proposta pede o CPF e cria o rascunho', async () => {
      simularApi()
      apiPost.mockImplementation(async () => {
        simularApi({ proposta: rascunho })
        return { data: rascunho }
      })
      const usuarioDaTela = abrir('/propostas/nova/m1')

      const iniciar = await screen.findByRole('button', { name: /iniciar preenchimento/i })
      expect(iniciar).toBeDisabled()
      await usuarioDaTela.type(screen.getByLabelText(/cpf ou cnpj/i), '529.982.247-25')
      await usuarioDaTela.type(screen.getByLabelText(/telefone/i), '55 99999-0000')
      await usuarioDaTela.click(iniciar)

      expect(apiPost).toHaveBeenCalledWith('/propostas', {
        manifestacaoId: 'm1',
        cpfCnpj: '529.982.247-25',
        razaoSocial: undefined,
        telefone: '55 99999-0000',
      })
      expect(await screen.findByLabelText(/empresa\/projeto/i)).toHaveValue('Irrigação inteligente')
    })

    it('com cadastro de empreendedor não pede o CPF de novo', async () => {
      simularApi({ cadastro: { cpfCnpj: '52998224725', razaoSocial: null, telefone: null } })
      apiPost.mockResolvedValue({ data: rascunho })
      const usuarioDaTela = abrir('/propostas/nova/m1')

      await usuarioDaTela.click(await screen.findByRole('button', { name: /iniciar preenchimento/i }))
      expect(screen.queryByLabelText(/cpf ou cnpj/i)).not.toBeInTheDocument()
      expect(apiPost).toHaveBeenCalledWith('/propostas', { manifestacaoId: 'm1' })
    })

    it('mostra o erro da API, como CPF inválido', async () => {
      simularApi()
      apiPost.mockRejectedValue(erroDaApi(400, 'CPF ou CNPJ inválido.'))
      const usuarioDaTela = abrir('/propostas/nova/m1')

      await usuarioDaTela.type(await screen.findByLabelText(/cpf ou cnpj/i), '123')
      await usuarioDaTela.click(screen.getByRole('button', { name: /iniciar preenchimento/i }))
      expect(await screen.findByRole('alert')).toHaveTextContent('CPF ou CNPJ inválido.')
    })
  })

  describe('Rascunho', () => {
    it('recupera o que foi salvo e salva de novo com campos em branco', async () => {
      simularApi({ proposta: rascunho })
      apiPatch.mockResolvedValue({ data: rascunho })
      const usuarioDaTela = abrir('/propostas/p1')

      expect(await screen.findByLabelText(/empresa\/projeto/i)).toHaveValue('Irrigação inteligente')
      expect(screen.getByLabelText(/empreendedores/i)).toHaveValue('Lucas e Marina')
      expect(screen.getByText('Rascunho')).toBeInTheDocument()

      await usuarioDaTela.click(screen.getByRole('button', { name: /próxima/i }))
      const resumo = screen.getByLabelText(/resumo executivo/i)
      expect(resumo).toHaveValue('Resumo já salvo')
      expect(resumo).toHaveAccessibleDescription('Problema, solução e mercado.')
      await usuarioDaTela.clear(resumo)
      await usuarioDaTela.click(screen.getByRole('button', { name: /salvar rascunho/i }))

      expect(apiPatch).toHaveBeenCalledWith('/propostas/p1', {
        titulo: 'Irrigação inteligente',
        resumoExecutivo: null,
        potencialPoluidor: null,
        respostas: { empreendedores: 'Lucas e Marina', propostaDeValor: null, estagioDeEvolucao: null },
      })
      expect(await screen.findByText(/rascunho salvo/i)).toBeInTheDocument()
      expect(apiPost).not.toHaveBeenCalled()
    })

    it('mostra o percentual de itens obrigatórios e marca a etapa completa', async () => {
      simularApi({ proposta: rascunho })
      const usuarioDaTela = abrir('/propostas/p1')

      // Obrigatórios: 5 perguntas e 2 documentos; o rascunho tem 3 perguntas respondidas.
      expect(await screen.findByText('43% dos itens obrigatórios preenchidos')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /contato\s*\(completa\)/i })).toHaveAttribute('aria-current', 'step')

      await usuarioDaTela.click(screen.getByRole('button', { name: /produto ou serviço/i }))
      await usuarioDaTela.selectOptions(screen.getByLabelText(/potencial poluidor/i), 'BAIXO')
      expect(screen.getByText('57% dos itens obrigatórios preenchidos')).toBeInTheDocument()
    })

    it('a opção "Outro" do estágio de evolução abre um texto livre', async () => {
      simularApi({ proposta: rascunho })
      apiPatch.mockResolvedValue({ data: rascunho })
      const usuarioDaTela = abrir('/propostas/p1')

      await usuarioDaTela.click(await screen.findByRole('button', { name: /produto ou serviço/i }))
      await usuarioDaTela.selectOptions(screen.getByLabelText(/estágio de evolução/i), 'Outro')
      await usuarioDaTela.type(screen.getByLabelText('Estágio de evolução: qual?'), 'Piloto com a prefeitura')
      await usuarioDaTela.click(screen.getByRole('button', { name: /salvar rascunho/i }))

      expect(apiPatch).toHaveBeenCalledWith(
        '/propostas/p1',
        expect.objectContaining({
          respostas: expect.objectContaining({ estagioDeEvolucao: 'Piloto com a prefeitura' }),
        }),
      )
    })

    it('salva sozinho a cada 60 segundos, só quando há alteração', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true })
      try {
        simularApi({ proposta: rascunho })
        apiPatch.mockResolvedValue({ data: rascunho })
        const queryClient = criarQueryClient({ retry: false })
        render(
          <QueryClientProvider client={queryClient}>
            <MemoryRouter initialEntries={['/propostas/p1']}><App /></MemoryRouter>
          </QueryClientProvider>,
        )
        const usuarioDaTela = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })

        const empreendedores = await screen.findByLabelText(/empreendedores/i)
        await act(() => vi.advanceTimersByTimeAsync(60_000))
        expect(apiPatch).not.toHaveBeenCalled()

        await usuarioDaTela.type(empreendedores, ' e Ana')
        await act(() => vi.advanceTimersByTimeAsync(60_000))
        expect(apiPatch).toHaveBeenCalledTimes(1)
        expect(apiPatch).toHaveBeenCalledWith(
          '/propostas/p1',
          expect.objectContaining({ respostas: expect.objectContaining({ empreendedores: 'Lucas e Marina e Ana' }) }),
        )
        expect(await screen.findByText(/salvo automaticamente às/i)).toBeInTheDocument()

        await act(() => vi.advanceTimersByTimeAsync(60_000))
        expect(apiPatch).toHaveBeenCalledTimes(1)
      } finally {
        vi.useRealTimers()
      }
    })

    it('ao sair para outra tela, salva o que ainda não foi salvo', async () => {
      simularApi({ proposta: rascunho })
      apiPatch.mockResolvedValue({ data: rascunho })
      const usuarioDaTela = abrir('/propostas/p1')

      await usuarioDaTela.type(await screen.findByLabelText(/empreendedores/i), ' e Ana')
      expect(apiPatch).not.toHaveBeenCalled()
      await usuarioDaTela.click(screen.getByRole('link', { name: 'Editais' }))

      expect(apiPatch).toHaveBeenCalledWith(
        '/propostas/p1',
        expect.objectContaining({ respostas: expect.objectContaining({ empreendedores: 'Lucas e Marina e Ana' }) }),
      )
    })

    it('envia o arquivo escolhido com o tipo do documento', async () => {
      simularApi({ proposta: rascunho })
      apiPost.mockResolvedValue({ data: {} })
      const usuarioDaTela = abrir('/propostas/p1')
      const arquivo = new File(['%PDF-1.4'], 'plano.pdf', { type: 'application/pdf' })

      await usuarioDaTela.click(await screen.findByRole('button', { name: /documentos e envio/i }))
      await usuarioDaTela.upload(screen.getByLabelText('Enviar arquivo: Plano de negócio'), arquivo)

      await waitFor(() => expect(apiPost).toHaveBeenCalledTimes(1))
      const [rota, corpo] = apiPost.mock.calls[0] as [string, FormData]
      expect(rota).toBe('/propostas/p1/documentos')
      expect(corpo.get('tipoDocumento')).toBe('PLANO_DE_NEGOCIO')
      expect((corpo.get('arquivo') as File).name).toBe('plano.pdf')
      expect(await screen.findByText(/"plano.pdf" enviado/i)).toBeInTheDocument()
    })

    it('recusa arquivo acima de 10 MB sem chamar a API', async () => {
      simularApi({ proposta: rascunho })
      const usuarioDaTela = abrir('/propostas/p1')
      const grande = new File([new Uint8Array(10 * 1024 * 1024 + 1)], 'grande.pdf', { type: 'application/pdf' })

      await usuarioDaTela.click(await screen.findByRole('button', { name: /documentos e envio/i }))
      await usuarioDaTela.upload(screen.getByLabelText('Enviar arquivo: Documento pessoal'), grande)

      expect(await screen.findByRole('alert')).toHaveTextContent('no máximo 10 MB')
      expect(apiPost).not.toHaveBeenCalled()
    })
  })

  describe('Submissão', () => {
    it('pede confirmação, salva, envia e passa a mostrar a proposta só para leitura', async () => {
      simularApi({ proposta: rascunho })
      apiPatch.mockResolvedValue({ data: rascunho })
      apiPost.mockResolvedValue({ data: enviada })
      const usuarioDaTela = abrir('/propostas/p1')

      await usuarioDaTela.click(await screen.findByRole('button', { name: /produto ou serviço/i }))
      await usuarioDaTela.selectOptions(screen.getByLabelText(/potencial poluidor/i), 'BAIXO')
      // O envio só é oferecido na última etapa.
      expect(screen.queryByRole('button', { name: 'Enviar proposta' })).not.toBeInTheDocument()
      await usuarioDaTela.click(screen.getByRole('button', { name: /próxima/i }))
      await usuarioDaTela.click(screen.getByRole('button', { name: 'Enviar proposta' }))
      expect(apiPost).not.toHaveBeenCalled()
      await usuarioDaTela.click(screen.getByRole('button', { name: /confirmar envio/i }))

      expect(apiPatch).toHaveBeenCalledWith('/propostas/p1', {
        titulo: 'Irrigação inteligente',
        resumoExecutivo: 'Resumo já salvo',
        potencialPoluidor: 'BAIXO',
        respostas: { empreendedores: 'Lucas e Marina', propostaDeValor: null, estagioDeEvolucao: null },
      })
      expect(apiPost).toHaveBeenCalledWith('/propostas/p1/submissao')
      expect(await screen.findByText(/proposta enviada em/i)).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /salvar rascunho/i })).not.toBeInTheDocument()
      expect(screen.queryByLabelText(/resumo executivo/i)).not.toBeInTheDocument()
    })

    it('submissão incompleta mostra o que falta e mantém o formulário', async () => {
      simularApi({ proposta: rascunho })
      apiPatch.mockResolvedValue({ data: rascunho })
      apiPost.mockRejectedValue(
        erroDaApi(400, ['Selecione o potencial poluidor.', 'Anexe o documento: Plano de negócio.']),
      )
      const usuarioDaTela = abrir('/propostas/p1')

      await usuarioDaTela.click(await screen.findByRole('button', { name: /documentos e envio/i }))
      await usuarioDaTela.click(screen.getByRole('button', { name: 'Enviar proposta' }))
      await usuarioDaTela.click(screen.getByRole('button', { name: /confirmar envio/i }))

      const alerta = await screen.findByRole('alert')
      expect(within(alerta).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
        'Selecione o potencial poluidor.',
        'Anexe o documento: Plano de negócio.',
      ])
      expect(screen.getByRole('button', { name: /salvar rascunho/i })).toBeInTheDocument()
    })
  })

  describe('Falha com o formulário aberto', () => {
    const RESUMO = 'Texto longo que ainda não foi salvo'

    async function digitarResumo(usuarioDaTela: ReturnType<typeof userEvent.setup>) {
      await usuarioDaTela.click(await screen.findByRole('button', { name: /o negócio/i }))
      const resumo = screen.getByLabelText(/resumo executivo/i)
      await usuarioDaTela.clear(resumo)
      await usuarioDaTela.type(resumo, RESUMO)
    }

    async function enviar(usuarioDaTela: ReturnType<typeof userEvent.setup>) {
      await usuarioDaTela.click(screen.getByRole('button', { name: /documentos e envio/i }))
      await usuarioDaTela.click(screen.getByRole('button', { name: 'Enviar proposta' }))
      await usuarioDaTela.click(screen.getByRole('button', { name: /confirmar envio/i }))
    }

    async function conferirQueOTextoContinua(usuarioDaTela: ReturnType<typeof userEvent.setup>) {
      expect(screen.queryByText(/não foi possível abrir esta proposta/i)).not.toBeInTheDocument()
      await usuarioDaTela.click(screen.getByRole('button', { name: /o negócio/i }))
      expect(screen.getByLabelText(/resumo executivo/i)).toHaveValue(RESUMO)
      expect(screen.getByRole('button', { name: /salvar rascunho/i })).toBeInTheDocument()
    }

    it('enviar com a sessão vencida mantém o formulário e o texto digitado', async () => {
      simularApi({ proposta: rascunho })
      const usuarioDaTela = abrir('/propostas/p1')
      await digitarResumo(usuarioDaTela)

      // A sessão venceu: tudo passa a responder 401, inclusive as consultas.
      const sessaoVencida = erroDaApi(401, 'Sessão inválida ou expirada.')
      apiPatch.mockRejectedValue(sessaoVencida)
      apiPost.mockRejectedValue(sessaoVencida)
      apiGet.mockRejectedValue(sessaoVencida)
      await enviar(usuarioDaTela)

      expect(await screen.findByRole('alert')).toHaveTextContent(/sua sessão expirou/i)
      await conferirQueOTextoContinua(usuarioDaTela)
    })

    it('se a proposta não puder ser consultada de novo, o formulário continua na tela', async () => {
      simularApi({ proposta: rascunho })
      const usuarioDaTela = abrir('/propostas/p1')
      await digitarResumo(usuarioDaTela)

      // O envio falha e a nova consulta da proposta também.
      apiPatch.mockRejectedValue(erroDaApi(500, 'Erro interno do servidor.'))
      apiGet.mockRejectedValue(erroDaApi(500, 'Erro interno do servidor.'))
      await enviar(usuarioDaTela)

      expect(await screen.findByText(/não foi possível atualizar os dados desta proposta/i)).toBeInTheDocument()
      await conferirQueOTextoContinua(usuarioDaTela)
    })

    it('se a proposta deixou de ser acessível, os dados antigos saem da tela', async () => {
      simularApi({ proposta: rascunho })
      const usuarioDaTela = abrir('/propostas/p1')
      await digitarResumo(usuarioDaTela)

      apiPatch.mockRejectedValue(erroDaApi(404, 'Proposta não encontrada.'))
      apiGet.mockRejectedValue(erroDaApi(404, 'Proposta não encontrada.'))
      await enviar(usuarioDaTela)

      expect(await screen.findByText(/não foi possível abrir esta proposta/i)).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /salvar rascunho/i })).not.toBeInTheDocument()
    })

    it('proposta que nunca chegou a abrir continua mostrando a tela de erro', async () => {
      simularApi()
      abrir('/propostas/p1')
      expect(await screen.findByText(/não foi possível abrir esta proposta/i)).toBeInTheDocument()
    })
  })

  describe('Depois do envio', () => {
    it('mostra o resultado publicado na proposta do empreendedor', async () => {
      simularApi({ proposta: { ...rascunho, status: 'RESULTADO_PUBLICADO', editavel: false } })
      abrir('/propostas/p1')

      const resultado = within(await screen.findByRole('region', { name: 'Resultado da avaliação' }))
      expect(await resultado.findByText('Selecionada')).toBeInTheDocument()
      expect(resultado.getByText('4,2 / 5')).toBeInTheDocument()
      expect(resultado.getByText('Atendeu aos critérios.')).toBeInTheDocument()
    })
    it('mostra os dados, os documentos e o andamento, sem edição', async () => {
      simularApi({
        proposta: enviada,
        historico: [
          {
            statusAnterior: null,
            statusNovo: 'SUBMETIDO',
            justificativa: null,
            alteradoEm: '2026-11-12T15:00:00.000Z',
            alteradoPor: { nome: 'Lucas Almeida' },
          },
        ],
      })
      abrir('/propostas/p1')

      expect(await screen.findByText('Resumo já salvo')).toBeInTheDocument()
      expect(screen.getByText('Lucas e Marina')).toBeInTheDocument()
      expect(screen.getByText('Baixo')).toBeInTheDocument()
      // Pergunta opcional sem resposta não aparece; obrigatória em branco aparece vazia.
      expect(screen.queryByText('Proposta de valor')).not.toBeInTheDocument()
      expect(screen.getByText('Estágio de evolução')).toBeInTheDocument()
      expect(screen.getByText(/plano\.pdf · versão 2 · 2 KB/)).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Baixar Plano de negócio' })).toBeInTheDocument()
      expect(await screen.findByRole('heading', { name: 'Andamento' })).toBeInTheDocument()
      expect(screen.queryByLabelText(/arquivo:/i)).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /enviar proposta/i })).not.toBeInTheDocument()
    })

    it('mostra a etapa atual e o status com texto, sem depender da cor', async () => {
      simularApi({ proposta: { ...enviada, status: 'EM_AVALIACAO' } })
      abrir('/propostas/p1')

      const situacao = await screen.findByRole('region', { name: 'Situação da proposta' })
      const etapas = within(situacao).getAllByRole('listitem').map((item) => item.textContent)
      expect(etapas).toEqual(['Preenchimentoconcluída', 'Triagemconcluída', '3Avaliaçãoetapa atual', '4Resultadoa fazer'])
      expect(within(situacao).getByText('Avaliação').closest('li')).toHaveAttribute('aria-current', 'step')
      expect(within(situacao).getByText('Em avaliação')).toBeInTheDocument()
      expect(within(situacao).getByText(/está com os avaliadores/i)).toBeInTheDocument()
      expect(within(situacao).getByText(/atualizado em 12\/11\/2026/i)).toBeInTheDocument()
    })

    it('proposta reprovada na triagem mostra o motivo', async () => {
      simularApi({
        proposta: { ...enviada, status: 'REPROVADO_TRIAGEM' },
        historico: [
          {
            statusAnterior: 'EM_TRIAGEM',
            statusNovo: 'REPROVADO_TRIAGEM',
            justificativa: 'Não é de base tecnológica.',
            alteradoEm: '2026-11-13T15:00:00.000Z',
            alteradoPor: { nome: 'Marta Andrade' },
          },
        ],
      })
      abrir('/propostas/p1')
      const situacao = await screen.findByRole('region', { name: 'Situação da proposta' })
      expect(within(situacao).getByText('Motivo: Não é de base tecnológica.')).toBeInTheDocument()
    })

    it('com ajuste solicitado mostra o pedido e permite reenviar', async () => {
      simularApi({
        proposta: { ...enviada, status: 'PENDENTE_CORRECAO', editavel: true },
        historico: [
          {
            statusAnterior: 'EM_TRIAGEM',
            statusNovo: 'PENDENTE_CORRECAO',
            justificativa: 'Detalhar o mercado-alvo.',
            alteradoEm: '2026-11-13T15:00:00.000Z',
            alteradoPor: { nome: 'Marta Andrade' },
          },
        ],
      })
      abrir('/propostas/p1')

      expect(await screen.findByText(/pediu ajustes na proposta/i)).toBeInTheDocument()
      // Só as pendências em aberto aparecem como o que corrigir.
      const oQueCorrigir = await screen.findByRole('list', { name: 'O que corrigir' })
      expect(within(oQueCorrigir).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
        'Segmento de clientes (O Negócio): Detalhar o público.',
      ])
      expect(screen.getAllByText('Detalhar o mercado-alvo.').length).toBeGreaterThan(0)
      await userEvent.click(screen.getByRole('button', { name: /documentos e envio/i }))
      expect(screen.getByRole('button', { name: 'Reenviar proposta' })).toBeInTheDocument()
      expect(screen.getByLabelText('Substituir arquivo: Plano de negócio')).toBeInTheDocument()
    })
  })
})
