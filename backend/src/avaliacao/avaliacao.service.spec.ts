import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common'
import { QueryFailedError, type DataSource, type EntityManager } from 'typeorm'
import type { AuthUser } from '../auth/auth.types'
import type { AcessoDoAvaliadorService } from '../avaliadores/acesso.service'
import { Avaliacao } from '../database/entities/avaliacao.entity'
import { PlanoDeNegocio } from '../database/entities/plano-de-negocio.entity'
import { StatusProposta, TipoUsuario } from '../database/enums'
import { AvaliacaoService } from './avaliacao.service'
import { CRITERIOS, RUBRICA, conferirNotas, pontuacaoTotal } from './rubrica'

const S = StatusProposta
const ana: AuthUser = { id: 'u-ana', email: 'a@x.com', name: 'Ana', role: TipoUsuario.AVALIADOR }
const NOTAS = { inovacao: 5, modeloNegocio: 3, equipe: 4, impacto: 4, viabilidade: 4 }
const PARECER = 'Proposta consistente, com equipe complementar.'

describe('Rubrica', () => {
  it('tem cinco critérios de 0 a 5 e os pesos somam 100%', () => {
    expect(RUBRICA.criterios.map((c) => c.id)).toEqual([...CRITERIOS])
    expect(RUBRICA.criterios.every((c) => c.notaMinima === 0 && c.notaMaxima === 5)).toBe(true)
    expect(RUBRICA.criterios.reduce((soma, c) => soma + c.peso, 0)).toBeCloseTo(1)
  })

  it('pontuação total é a soma de nota × peso', () => {
    expect(pontuacaoTotal(NOTAS)).toBe(4)
    expect(pontuacaoTotal({ inovacao: 5, modeloNegocio: 5, equipe: 5, impacto: 5, viabilidade: 5 })).toBe(5)
    expect(pontuacaoTotal({ inovacao: 0, modeloNegocio: 0, equipe: 0, impacto: 0, viabilidade: 0 })).toBe(0)
    expect(pontuacaoTotal({ inovacao: 1, modeloNegocio: 2, equipe: 2, impacto: 2, viabilidade: 2 })).toBe(1.8)
  })

  it.each([
    ['fracionária', 3.5],
    ['negativa', -1],
    ['acima do máximo', 6],
    ['em texto', '4'],
    ['booleana', true],
    ['não numérica', Number.NaN],
    ['infinita', Number.POSITIVE_INFINITY],
    ['em lista', [4]],
  ])('recusa nota %s', (_caso, valor) => {
    const { erros, notas } = conferirNotas({ ...NOTAS, equipe: valor }, true)
    expect(erros).toEqual(['"Equipe": a nota deve ser um número inteiro de 0 a 5.'])
    expect(notas.equipe).toBeUndefined()
  })

  it('aceita os limites 0 e 5 e recusa critério desconhecido', () => {
    expect(conferirNotas({ ...NOTAS, inovacao: 0, equipe: 5 }, true).erros).toEqual([])
    expect(conferirNotas({ ...NOTAS, notaTotal: 5 }, true).erros).toEqual(['Critério desconhecido: notaTotal.'])
  })

  it('na avaliação definitiva, critério ausente é erro; fora dela, não', () => {
    const { equipe: _, ...semEquipe } = NOTAS
    expect(conferirNotas(semEquipe, true).erros).toEqual(['Informe a nota de "Equipe".'])
    expect(conferirNotas({ ...semEquipe, impacto: null }, false)).toEqual({
      notas: { inovacao: 5, modeloNegocio: 3, viabilidade: 4 },
      erros: [],
    })
  })
})

describe('AvaliacaoService', () => {
  let plano: { id: string; status: StatusProposta } | null
  let avaliacoes: Record<string, unknown>[]

  const manager = {
    findOne: vi.fn(async (entidade: unknown, opcoes: { where: Record<string, unknown> }) => {
      if (entidade === PlanoDeNegocio) return plano
      return avaliacoes.find((a) => a.planoDeNegocioId === opcoes.where.planoDeNegocioId && a.avaliadorId === opcoes.where.avaliadorId) ?? null
    }),
    find: vi.fn(async (_entidade: unknown, opcoes: { where: Record<string, unknown> }) =>
      avaliacoes.filter((a) => a.planoDeNegocioId === opcoes.where.planoDeNegocioId && a.statusRascunho === opcoes.where.statusRascunho),
    ),
    create: vi.fn((_entidade: unknown, dados: Record<string, unknown>) => ({ ...dados })),
    save: vi.fn(async (linha: Record<string, unknown>) => {
      if (!linha.id) {
        linha.id = `a-${avaliacoes.length + 1}`
        avaliacoes.push(linha)
      }
      linha.atualizadoEm = new Date('2026-11-13T12:00:00Z')
      return linha
    }),
  }
  const dataSource = {
    manager,
    transaction: vi.fn((executar: (m: EntityManager) => unknown) => executar(manager as unknown as EntityManager)),
  }
  const acesso = { exigirDesignacao: vi.fn() }
  const service = new AvaliacaoService(
    dataSource as unknown as DataSource,
    acesso as unknown as AcessoDoAvaliadorService,
  )
  const enviar = (notas: Record<string, unknown> = NOTAS, parecer: string | null | undefined = PARECER) =>
    service.finalizar('p-1', { notas, parecer }, ana)

  beforeEach(() => {
    vi.clearAllMocks()
    plano = { id: 'p-1', status: S.EM_AVALIACAO }
    avaliacoes = []
    acesso.exigirDesignacao.mockResolvedValue({ id: 'des-1', avaliadorId: 'av-ana' })
  })

  it('registra as notas e o parecer, calcula o total e finaliza', async () => {
    const registrada = await enviar(NOTAS, `  ${PARECER}  `)

    expect(acesso.exigirDesignacao).toHaveBeenCalledWith('p-1', ana, manager)
    expect(avaliacoes).toEqual([
      expect.objectContaining({
        planoDeNegocioId: 'p-1',
        avaliadorId: 'av-ana',
        rubricaId: 'pampatec-mvp-v1',
        notaInovacao: 5,
        notaModeloNegocio: 3,
        notaEquipe: 4,
        notaImpacto: 4,
        notaViabilidade: 4,
        notaTotal: '4.00',
        parecerDescritivo: PARECER,
        statusRascunho: false,
      }),
    ])
    expect(avaliacoes[0].avaliadoEm).toBeInstanceOf(Date)
    expect(registrada).toMatchObject({ notas: NOTAS, pontuacaoTotal: 4, parecer: PARECER, finalizada: true })
  })

  it('o total vem do cálculo do backend, não de um valor enviado', async () => {
    await expect(enviar({ ...NOTAS, pontuacaoTotal: 5 })).rejects.toThrow(BadRequestException)
    await expect(service.finalizar('p-1', { notas: NOTAS, parecer: PARECER, notaTotal: 5 } as never, ana)).resolves.toMatchObject({ pontuacaoTotal: 4 })
  })

  it('exige todos os critérios e o parecer, listando o que falta', async () => {
    const erro = await enviar({ inovacao: 5, equipe: 9 }, '   ').catch((e: unknown) => e)

    expect(erro).toBeInstanceOf(BadRequestException)
    expect(((erro as BadRequestException).getResponse() as { message: string[] }).message).toEqual([
      'Informe a nota de "Modelo de Negócio".',
      '"Equipe": a nota deve ser um número inteiro de 0 a 5.',
      'Informe a nota de "Impacto e Sustentabilidade".',
      'Informe a nota de "Viabilidade de Mercado".',
      'Escreva o parecer descritivo.',
    ])
    expect(avaliacoes).toEqual([])
    expect(acesso.exigirDesignacao).not.toHaveBeenCalled()
  })

  it('recusa parecer acima de 2000 caracteres e sem notas', async () => {
    await expect(enviar(NOTAS, 'a'.repeat(2001))).rejects.toThrow(BadRequestException)
    await expect(service.finalizar('p-1', { parecer: PARECER }, ana)).rejects.toThrow(BadRequestException)
    await expect(enviar(NOTAS, 'a'.repeat(2000))).resolves.toBeDefined()
  })

  it('não aceita uma segunda avaliação do mesmo avaliador para a mesma proposta', async () => {
    await enviar()
    await expect(enviar({ ...NOTAS, inovacao: 0 })).rejects.toThrow('Você já enviou a avaliação desta proposta.')
    expect(avaliacoes).toHaveLength(1)
    expect(avaliacoes[0].notaInovacao).toBe(5)
  })

  it('dois envios simultâneos: o que esbarra na chave única recebe 409', async () => {
    manager.save.mockRejectedValueOnce(new QueryFailedError('insert', [], Object.assign(new Error('dup'), { code: '23505' })))
    await expect(enviar()).rejects.toThrow(ConflictException)
  })

  it.each([S.SUBMETIDO, S.EM_TRIAGEM, S.PENDENTE_CORRECAO, S.REPROVADO_TRIAGEM, S.DECISAO_REGISTRADA, S.RESULTADO_PUBLICADO])(
    'proposta em %s não recebe avaliação',
    async (status) => {
      plano = { id: 'p-1', status }
      await expect(enviar()).rejects.toThrow('Esta proposta não está em avaliação.')
      expect(avaliacoes).toEqual([])
    },
  )

  it('bloqueia a proposta antes de conferir a designação', async () => {
    const ordem: string[] = []
    manager.findOne.mockImplementationOnce(async (_entidade: unknown, opcoes: { where: Record<string, unknown>; lock?: unknown }) => {
      ordem.push(opcoes.lock ? 'proposta bloqueada' : 'proposta sem bloqueio')
      return plano
    })
    acesso.exigirDesignacao.mockImplementationOnce(async () => {
      ordem.push('designação conferida')
      return { id: 'des-1', avaliadorId: 'av-ana' }
    })
    await enviar()
    expect(ordem).toEqual(['proposta bloqueada', 'designação conferida'])
  })

  it('sem designação, a resposta é 403 mesmo com a proposta fora da avaliação', async () => {
    plano = { id: 'p-1', status: S.DECISAO_REGISTRADA }
    acesso.exigirDesignacao.mockRejectedValue(new ForbiddenException('Você não tem designação válida para esta proposta.'))
    await expect(enviar()).rejects.toThrow(ForbiddenException)
  })

  it('sem designação válida não registra nem consulta', async () => {
    acesso.exigirDesignacao.mockRejectedValue(new ForbiddenException('Você não tem designação válida para esta proposta.'))
    await expect(enviar()).rejects.toThrow(ForbiddenException)
    await expect(service.consultar('p-1', ana)).rejects.toThrow(ForbiddenException)
    expect(avaliacoes).toEqual([])
  })

  it('consultar devolve a rubrica e, antes de avaliar, nenhuma avaliação', async () => {
    const formulario = await service.consultar('p-1', ana)
    expect(formulario).toMatchObject({ avaliacao: null, podeAvaliar: true })
    expect(formulario.rubrica.criterios).toHaveLength(5)
    expect(formulario.rubrica.criterios[0]).toEqual({
      id: 'inovacao',
      nome: 'Inovação e Diferencial',
      descricao: expect.any(String),
      peso: 0.2,
      notaMinima: 0,
      notaMaxima: 5,
    })
  })

  it('depois de finalizada, a consulta mostra a avaliação só para leitura', async () => {
    await enviar()
    expect(await service.consultar('p-1', ana)).toMatchObject({
      podeAvaliar: false,
      avaliacao: { notas: NOTAS, pontuacaoTotal: 4, finalizada: true },
    })
    // Depois da decisão, a avaliação enviada continua consultável.
    plano = { id: 'p-1', status: S.DECISAO_REGISTRADA }
    expect((await service.consultar('p-1', ana)).avaliacao).toMatchObject({ finalizada: true })
  })

  it('cada avaliador só enxerga a própria avaliação', async () => {
    await enviar()
    acesso.exigirDesignacao.mockResolvedValue({ id: 'des-2', avaliadorId: 'av-bruno' })
    expect(await service.consultar('p-1', { ...ana, id: 'u-bruno' })).toMatchObject({ avaliacao: null, podeAvaliar: true })
  })

  describe('rascunho (RF25)', () => {
    const salvar = (notas: Record<string, unknown> | undefined, parecer?: string | null) =>
      service.salvarRascunho('p-1', { notas, parecer }, ana)

    it('salva notas e parecer incompletos, sem finalizar e sem total', async () => {
      const rascunho = await salvar({ inovacao: 5, equipe: 0 }, '  Começo do parecer  ')

      expect(avaliacoes).toEqual([
        expect.objectContaining({
          planoDeNegocioId: 'p-1',
          avaliadorId: 'av-ana',
          notaInovacao: 5,
          notaModeloNegocio: null,
          notaEquipe: 0,
          notaImpacto: null,
          notaViabilidade: null,
          notaTotal: null,
          parecerDescritivo: 'Começo do parecer',
          statusRascunho: true,
          avaliadoEm: null,
        }),
      ])
      expect(rascunho).toMatchObject({ finalizada: false, pontuacaoTotal: null, notas: { inovacao: 5, equipe: 0, impacto: null } })
    })

    it('aceita rascunho vazio e parecer em branco', async () => {
      await expect(salvar(undefined)).resolves.toMatchObject({ finalizada: false, parecer: null })
      await expect(salvar({}, '   ')).resolves.toMatchObject({ parecer: null })
      expect(avaliacoes).toHaveLength(1)
    })

    it('salvar de novo atualiza o mesmo rascunho, inclusive apagando o que saiu', async () => {
      await salvar({ inovacao: 5, equipe: 2 }, 'Primeira versão')
      const segundo = await salvar({ inovacao: 3, impacto: null }, 'Segunda versão')

      expect(avaliacoes).toHaveLength(1)
      expect(segundo).toMatchObject({ notas: { inovacao: 3, equipe: null, impacto: null }, parecer: 'Segunda versão' })
    })

    it('com todas as notas, o rascunho já mostra o total calculado', async () => {
      expect(await salvar(NOTAS)).toMatchObject({ pontuacaoTotal: 4, finalizada: false, parecer: null })
    })

    it('mantém a validação de tipo e limite do que foi informado', async () => {
      for (const notas of [{ inovacao: 6 }, { inovacao: -1 }, { inovacao: 2.5 }, { inovacao: '3' }, { bonus: 1 }]) {
        await expect(salvar(notas)).rejects.toThrow(BadRequestException)
      }
      await expect(salvar({}, 'a'.repeat(2001))).rejects.toThrow(BadRequestException)
      expect(avaliacoes).toEqual([])
    })

    it('recupera o rascunho na consulta e continua podendo avaliar', async () => {
      await salvar({ inovacao: 5 }, 'Rascunho')
      expect(await service.consultar('p-1', ana)).toMatchObject({
        podeAvaliar: true,
        avaliacao: { finalizada: false, notas: { inovacao: 5, equipe: null }, parecer: 'Rascunho' },
      })
    })

    it('o envio definitivo parte do rascunho, sem duplicar, e valida tudo', async () => {
      await salvar({ inovacao: 5 }, 'Rascunho')
      // Finalizar com o que está incompleto continua recusado.
      await expect(enviar({ inovacao: 5 }, 'Rascunho')).rejects.toThrow(BadRequestException)
      expect(avaliacoes[0].statusRascunho).toBe(true)

      const final = await enviar()
      expect(avaliacoes).toHaveLength(1)
      expect(final).toMatchObject({ finalizada: true, pontuacaoTotal: 4, parecer: PARECER })
      expect(avaliacoes[0].avaliadoEm).toBeInstanceOf(Date)
    })

    it('avaliação já enviada não é sobrescrita por rascunho', async () => {
      await enviar()
      await expect(salvar({ inovacao: 0 }, 'tentativa')).rejects.toThrow('Você já enviou a avaliação desta proposta.')
      expect(avaliacoes[0]).toMatchObject({ notaInovacao: 5, statusRascunho: false, parecerDescritivo: PARECER })
    })

    it('exige designação válida e proposta em avaliação', async () => {
      plano = { id: 'p-1', status: S.DECISAO_REGISTRADA }
      await expect(salvar(NOTAS)).rejects.toThrow('Esta proposta não está em avaliação.')
      plano = { id: 'p-1', status: S.EM_AVALIACAO }
      acesso.exigirDesignacao.mockRejectedValue(new ForbiddenException('Você não tem designação válida para esta proposta.'))
      await expect(salvar(NOTAS)).rejects.toThrow(ForbiddenException)
      expect(avaliacoes).toEqual([])
    })

    it('o rascunho de um avaliador não aparece para outro', async () => {
      await salvar({ inovacao: 5 }, 'Rascunho da Ana')
      acesso.exigirDesignacao.mockResolvedValue({ id: 'des-2', avaliadorId: 'av-bruno' })
      expect((await service.consultar('p-1', { ...ana, id: 'u-bruno' })).avaliacao).toBeNull()
      await service.salvarRascunho('p-1', { notas: { inovacao: 1 } }, { ...ana, id: 'u-bruno' })
      expect(avaliacoes).toHaveLength(2)
      expect(avaliacoes[0]).toMatchObject({ avaliadorId: 'av-ana', notaInovacao: 5 })
    })

    it('rascunho não entra nas avaliações usadas na consolidação', async () => {
      await salvar(NOTAS, PARECER)
      expect(await service.finalizadasDaProposta('p-1')).toEqual([])
    })
  })

  it('a consolidação recebe só as avaliações finalizadas', async () => {
    await enviar()
    avaliacoes.push({ id: 'a-r', planoDeNegocioId: 'p-1', avaliadorId: 'av-bruno', statusRascunho: true, notaInovacao: 2, notaTotal: null })

    const finalizadas = await service.finalizadasDaProposta('p-1')
    expect(finalizadas).toHaveLength(1)
    expect(finalizadas[0]).toMatchObject({ avaliadorId: 'av-ana', pontuacaoTotal: 4, finalizada: true })
  })
})
