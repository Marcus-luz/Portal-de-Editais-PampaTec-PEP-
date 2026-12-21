import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common'
import type { DataSource, EntityManager } from 'typeorm'
import type { AuthUser } from '../auth/auth.types'
import { Documento } from '../database/entities/documento.entity'
import { Manifestacao } from '../database/entities/manifestacao.entity'
import { Pendencia } from '../database/entities/pendencia.entity'
import { PlanoDeNegocio } from '../database/entities/plano-de-negocio.entity'
import { Triagem } from '../database/entities/triagem.entity'
import { DecisaoTriagem, StatusProposta, TipoDocumento, TipoUsuario } from '../database/enums'
import type { FluxoService } from '../fluxo/fluxo.service'
import { TriagemService } from './triagem.service'

const gestor: AuthUser = { id: 'u-gestor', email: 'g@x.com', name: 'Marta', role: TipoUsuario.GESTOR }
const D = DecisaoTriagem
const S = StatusProposta
const ENTIDADE = Symbol('entidade')
const PENDENCIA = { tipoDocumento: TipoDocumento.DOCUMENTO_PESSOAL, descricao: 'Arquivo ilegível.' }

describe('TriagemService', () => {
  let triagens: Record<string, unknown>[]
  let pendencias: Record<string, unknown>[]
  let documentos: Record<string, unknown>[]
  let plano: { id: string; status: StatusProposta; manifestacaoId: string } | null

  const manager = {
    create: vi.fn((entidade: unknown, dados: Record<string, unknown>) => ({ ...dados, [ENTIDADE]: entidade })),
    save: vi.fn(async (linha: Record<string, unknown> & { [ENTIDADE]?: unknown }) => {
      const agora = new Date('2026-11-12T12:00:00Z')
      if (linha[ENTIDADE] === Pendencia) {
        Object.assign(linha, { id: `pe-${pendencias.length + 1}`, criadaEm: agora })
        pendencias.push(linha)
      } else {
        Object.assign(linha, { id: `t-${triagens.length + 1}`, realizadaEm: agora })
        triagens.push(linha)
      }
      return linha
    }),
    findOne: vi.fn(async (entidade: unknown) => {
      if (entidade === PlanoDeNegocio) return plano
      if (entidade === Manifestacao) return { id: 'man-1', baseTecnologica: 'Sensores IoT' }
      return null
    }),
    find: vi.fn(async (entidade: unknown) => {
      if (entidade === Triagem) return triagens
      if (entidade === Pendencia) return [...pendencias]
      if (entidade === Documento) return documentos
      return []
    }),
    update: vi.fn(async (_entidade: unknown, _onde: unknown, dados: Record<string, unknown>) => {
      for (const pendencia of pendencias) if (pendencia.resolvidaEm === null) Object.assign(pendencia, dados)
    }),
  }
  const dataSource = {
    manager,
    transaction: vi.fn((executar: (m: EntityManager) => unknown) => executar(manager as unknown as EntityManager)),
  }
  const fluxo = { transicionar: vi.fn(), exigirConsulta: vi.fn() }
  const service = new TriagemService(
    dataSource as unknown as DataSource,
    fluxo as unknown as FluxoService,
  )

  beforeEach(() => {
    vi.clearAllMocks()
    triagens = []
    pendencias = []
    documentos = []
    plano = { id: 'p-1', status: S.EM_TRIAGEM, manifestacaoId: 'man-1' }
    fluxo.transicionar.mockResolvedValue({ id: 'p-1', statusAnterior: S.EM_TRIAGEM, status: S.EM_AVALIACAO })
  })

  it('iniciar leva a proposta para EM_TRIAGEM pelo fluxo', async () => {
    await service.iniciar('p-1', gestor)
    expect(fluxo.transicionar).toHaveBeenCalledWith({ planoId: 'p-1', para: S.EM_TRIAGEM, usuario: gestor })
    expect(triagens).toEqual([])
  })

  it.each([
    [D.APROVADA, true, undefined, S.EM_AVALIACAO, null],
    [D.APROVADA, true, '  Documentação completa.  ', S.EM_AVALIACAO, 'Documentação completa.'],
    [D.AJUSTE_SOLICITADO, true, 'Reenviar o documento pessoal.', S.PENDENTE_CORRECAO, 'Reenviar o documento pessoal.'],
    [D.REPROVADA, false, 'Não é de base tecnológica.', S.REPROVADO_TRIAGEM, 'Não é de base tecnológica.'],
    [D.REPROVADA, true, 'Documentação fora do prazo.', S.REPROVADO_TRIAGEM, 'Documentação fora do prazo.'],
  ])('%s (elegível: %s): move para o status certo e grava a decisão', async (decisao, elegivel, justificativa, status, gravada) => {
    const registrada = await service.registrar(
      'p-1',
      {
        decisao,
        elegivelBaseTecnologica: elegivel,
        justificativa,
        ...(decisao === D.AJUSTE_SOLICITADO ? { pendencias: [PENDENCIA] } : {}),
      },
      gestor,
    )

    expect(fluxo.transicionar).toHaveBeenCalledWith(
      { planoId: 'p-1', para: status, usuario: gestor, justificativa: gravada ?? undefined },
      manager,
    )
    expect(triagens).toEqual([
      expect.objectContaining({
        planoDeNegocioId: 'p-1',
        gestorId: gestor.id,
        decisao,
        elegivelBaseTecnologica: elegivel,
        justificativa: gravada,
      }),
    ])
    expect(registrada).toMatchObject({ decisao, justificativa: gravada, gestor: { id: gestor.id, nome: 'Marta' } })
  })

  it.each([D.REPROVADA, D.AJUSTE_SOLICITADO])('%s sem justificativa é recusada sem mover a proposta', async (decisao) => {
    for (const justificativa of [undefined, null, '', '   ', '​']) {
      await expect(
        service.registrar('p-1', { decisao, elegivelBaseTecnologica: true, justificativa }, gestor),
      ).rejects.toThrow(BadRequestException)
    }
    expect(fluxo.transicionar).not.toHaveBeenCalled()
    expect(triagens).toEqual([])
  })

  it('não aprova proposta que não é de base tecnológica (RN01)', async () => {
    await expect(
      service.registrar('p-1', { decisao: D.APROVADA, elegivelBaseTecnologica: false }, gestor),
    ).rejects.toThrow(/base tecnológica/)
    expect(fluxo.transicionar).not.toHaveBeenCalled()
    expect(triagens).toEqual([])
  })

  it('se o fluxo recusa a transição, a decisão não é gravada', async () => {
    fluxo.transicionar.mockRejectedValue(new ConflictException('Transição de SUBMETIDO para EM_AVALIACAO não é permitida.'))
    await expect(
      service.registrar('p-1', { decisao: D.APROVADA, elegivelBaseTecnologica: true }, gestor),
    ).rejects.toThrow(ConflictException)
    expect(triagens).toEqual([])
  })

  it.each([S.SUBMETIDO, S.PENDENTE_CORRECAO, S.EM_AVALIACAO, S.REPROVADO_TRIAGEM, S.DECISAO_REGISTRADA, S.RESULTADO_PUBLICADO])(
    'não registra decisão de triagem para proposta em %s',
    async (status) => {
      plano = { id: 'p-1', status, manifestacaoId: 'man-1' }
      await expect(
        service.registrar('p-1', { decisao: D.REPROVADA, elegivelBaseTecnologica: true, justificativa: 'Motivo' }, gestor),
      ).rejects.toThrow(ConflictException)
      expect(fluxo.transicionar).not.toHaveBeenCalled()
      expect(triagens).toEqual([])
    },
  )

  it('decisão para rascunho ou proposta inexistente responde como não encontrada', async () => {
    plano = { id: 'p-1', status: S.RASCUNHO, manifestacaoId: 'man-1' }
    await expect(service.registrar('p-1', { decisao: D.APROVADA, elegivelBaseTecnologica: true }, gestor)).rejects.toThrow(NotFoundException)
    plano = null
    await expect(service.registrar('p-1', { decisao: D.APROVADA, elegivelBaseTecnologica: true }, gestor)).rejects.toThrow(NotFoundException)
    expect(fluxo.transicionar).not.toHaveBeenCalled()
  })

  describe('pendências da solicitação de correção', () => {
    const corrigir = (itens: unknown[] | undefined, decisao = D.AJUSTE_SOLICITADO) =>
      service.registrar(
        'p-1',
        { decisao, elegivelBaseTecnologica: true, justificativa: 'Ver pendências.', pendencias: itens },
        gestor,
      )

    it('grava cada pendência com o campo ou o documento e devolve o nome do item', async () => {
      const registrada = await corrigir([
        { campo: 'segmentoDeClientes', descricao: '  Detalhar o público.  ' },
        { tipoDocumento: TipoDocumento.DOCUMENTO_PESSOAL, descricao: 'Arquivo ilegível.' },
        { campo: 'titulo', descricao: 'Usar o nome registrado.' },
      ])

      expect(pendencias).toEqual([
        expect.objectContaining({ triagemId: 't-1', campo: 'segmentoDeClientes', tipoDocumento: null, descricao: 'Detalhar o público.', resolvidaEm: null }),
        expect.objectContaining({ triagemId: 't-1', campo: null, tipoDocumento: 'DOCUMENTO_PESSOAL', descricao: 'Arquivo ilegível.' }),
        expect.objectContaining({ campo: 'titulo' }),
      ])
      expect(registrada.pendencias.map((p) => p.item)).toEqual([
        'Segmento de clientes (O Negócio)',
        'Documento pessoal',
        'Empresa/Projeto (Contato)',
      ])
    })

    it('solicitar correção exige ao menos uma pendência', async () => {
      for (const itens of [undefined, []]) {
        await expect(corrigir(itens)).rejects.toThrow(/ao menos uma pendência/)
      }
      expect(fluxo.transicionar).not.toHaveBeenCalled()
    })

    it.each([
      ['item que não é objeto', 'texto'],
      ['item nulo', null],
      ['sem campo nem documento', { descricao: 'x' }],
      ['campo e documento juntos', { campo: 'titulo', tipoDocumento: 'OUTRO', descricao: 'x' }],
      ['campo desconhecido', { campo: 'senhaHash', descricao: 'x' }],
      ['campo que não é texto', { campo: 1, descricao: 'x' }],
      ['documento desconhecido', { tipoDocumento: 'CONTRATO', descricao: 'x' }],
      ['sem descrição', { campo: 'titulo' }],
      ['descrição só com espaços', { campo: 'titulo', descricao: '   ' }],
      ['descrição acima do limite', { campo: 'titulo', descricao: 'a'.repeat(1001) }],
      ['propriedade a mais', { campo: 'titulo', descricao: 'x', resolvidaEm: '2026-01-01' }],
    ])('recusa %s sem mover a proposta', async (_caso, item) => {
      await expect(corrigir([PENDENCIA, item])).rejects.toThrow(/Pendência 2:/)
      expect(fluxo.transicionar).not.toHaveBeenCalled()
      expect(pendencias).toEqual([])
    })

    it('recusa mais de 30 pendências', async () => {
      await expect(corrigir(Array.from({ length: 31 }, () => PENDENCIA))).rejects.toThrow(/no máximo 30/)
    })

    it.each([D.APROVADA, D.REPROVADA])('%s não aceita pendências', async (decisao) => {
      await expect(corrigir([PENDENCIA], decisao)).rejects.toThrow(/só podem ser registradas ao solicitar correção/)
      expect(fluxo.transicionar).not.toHaveBeenCalled()
    })

    it('o empreendedor consulta as pendências pela regra de acesso do fluxo; a triagem seguinte as fecha', async () => {
      await corrigir([PENDENCIA, { campo: 'titulo', descricao: 'Ajustar.' }])
      const dono: AuthUser = { id: 'u-dono', email: 'd@x.com', name: 'D', role: TipoUsuario.EMPREENDEDOR }

      const abertas = await service.pendencias('p-1', dono)
      expect(fluxo.exigirConsulta).toHaveBeenCalledWith('p-1', dono)
      expect(abertas.map((p) => [p.item, p.descricao, p.resolvidaEm])).toEqual([
        ['Empresa/Projeto (Contato)', 'Ajustar.', null],
        ['Documento pessoal', 'Arquivo ilegível.', null],
      ])
      // Nada de quem triou nem da elegibilidade.
      expect(Object.keys(abertas[0]).sort()).toEqual(['campo', 'criadaEm', 'descricao', 'id', 'item', 'resolvidaEm', 'tipoDocumento'])

      // Depois do reenvio a proposta volta para triagem; a nova decisão do
      // gestor fecha as pendências antigas e pode abrir outras.
      await corrigir([{ campo: 'resumoExecutivo', descricao: 'Ainda falta o mercado.' }])
      const depois = await service.pendencias('p-1', dono)
      expect(depois.map((p) => [p.descricao, p.resolvidaEm instanceof Date])).toEqual([
        ['Ainda falta o mercado.', false],
        ['Ajustar.', true],
        ['Arquivo ilegível.', true],
      ])
    })

    it('quem não pode ver a proposta não vê as pendências', async () => {
      fluxo.exigirConsulta.mockRejectedValueOnce(new NotFoundException('Proposta não encontrada.'))
      await expect(service.pendencias('p-1', gestor)).rejects.toThrow(NotFoundException)
    })
  })

  it('checklist: mostra cada exigência documental, o arquivo atual e a pendência aberta', async () => {
    documentos = [
      { id: 'd-2', tipoDocumento: TipoDocumento.DOCUMENTO_PESSOAL, versao: 2, nomeArquivo: 'rg-novo.pdf', enviadoEm: new Date('2026-11-12T10:00:00Z') },
      { id: 'd-1', tipoDocumento: TipoDocumento.DOCUMENTO_PESSOAL, versao: 1, nomeArquivo: 'rg.pdf', enviadoEm: new Date('2026-11-11T10:00:00Z') },
      { id: 'd-3', tipoDocumento: TipoDocumento.OUTRO, versao: 1, nomeArquivo: 'extra.pdf', enviadoEm: new Date('2026-11-11T10:00:00Z') },
    ]
    triagens = [{ id: 't-1', decisao: D.AJUSTE_SOLICITADO, gestor: null }]
    pendencias = [{ id: 'pe-1', triagemId: 't-1', campo: null, tipoDocumento: TipoDocumento.DOCUMENTO_PESSOAL, descricao: 'Ilegível.', resolvidaEm: null }]

    const { exigencias } = await service.consultar('p-1')

    expect(exigencias.map((e) => [e.rotulo, e.obrigatorio, e.atendida, e.documento?.nomeArquivo ?? null, e.comPendencia])).toEqual([
      ['Plano de negócio', true, false, null, false],
      ['Documento pessoal', true, true, 'rg-novo.pdf', true],
      ['Outro documento', false, true, 'extra.pdf', false],
    ])
  })

  it('consultar devolve a base tecnológica declarada e as triagens com o gestor', async () => {
    triagens = [
      {
        id: 't-1',
        decisao: D.AJUSTE_SOLICITADO,
        elegivelBaseTecnologica: true,
        justificativa: 'Reenviar o documento.',
        realizadaEm: new Date('2026-11-12T12:00:00Z'),
        gestor: { id: gestor.id, nome: 'Marta', email: 'g@x.com', senhaHash: 'segredo' },
      },
    ]
    expect(await service.consultar('p-1')).toMatchObject({
      baseTecnologica: 'Sensores IoT',
      triagens: [
        {
          id: 't-1',
          decisao: D.AJUSTE_SOLICITADO,
          elegivelBaseTecnologica: true,
          justificativa: 'Reenviar o documento.',
          realizadaEm: new Date('2026-11-12T12:00:00Z'),
          gestor: { id: gestor.id, nome: 'Marta' },
          pendencias: [],
        },
      ],
    })
    // O gestor que triou aparece só com id e nome.
    expect(Object.keys((await service.consultar('p-1')).triagens[0].gestor ?? {})).toEqual(['id', 'nome'])
  })

  it('consultar não mostra rascunho nem proposta inexistente', async () => {
    plano = { id: 'p-1', status: S.RASCUNHO, manifestacaoId: 'man-1' }
    await expect(service.consultar('p-1')).rejects.toThrow(NotFoundException)
    plano = null
    await expect(service.consultar('p-1')).rejects.toThrow(NotFoundException)
  })
})
