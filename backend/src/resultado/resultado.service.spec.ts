import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common'
import { QueryFailedError, type DataSource, type EntityManager } from 'typeorm'
import type { AuthUser } from '../auth/auth.types'
import type { AvaliacaoFinalizada, AvaliacaoService } from '../avaliacao/avaliacao.service'
import { RUBRICA, type Notas } from '../avaliacao/rubrica'
import { Avaliacao } from '../database/entities/avaliacao.entity'
import { Decisao } from '../database/entities/decisao.entity'
import { DesignacaoAvaliador } from '../database/entities/designacao-avaliador.entity'
import { PlanoDeNegocio } from '../database/entities/plano-de-negocio.entity'
import { ResultadoDaDecisao, StatusProposta, TipoUsuario } from '../database/enums'
import type { FluxoService } from '../fluxo/fluxo.service'
import { consolidar } from './consolidacao'
import { ResultadoService } from './resultado.service'

const S = StatusProposta
const { SELECIONADA, NAO_SELECIONADA } = ResultadoDaDecisao
const marta: AuthUser = { id: 'u-marta', email: 'm@x.com', name: 'Marta', role: TipoUsuario.GESTOR }

const notas = (inovacao: number, modeloNegocio = inovacao, equipe = inovacao, impacto = inovacao, viabilidade = inovacao): Notas => ({
  inovacao,
  modeloNegocio,
  equipe,
  impacto,
  viabilidade,
})

describe('consolidar', () => {
  it('faz a média de cada critério e o total ponderado', () => {
    const resultado = consolidar([notas(5, 3, 4, 4, 4), notas(4, 4, 4, 2, 3), notas(3, 5, 4, 3, 5)])
    expect(resultado.criterios.map((c) => c.media)).toEqual([4, 4, 4, 3, 4])
    expect(resultado.pontuacaoTotal).toBe(3.8)
    expect(resultado.pontuacaoMaxima).toBe(5)
    expect(resultado.minimoTotal).toBe(2.5)
    expect(resultado.atendeMinimos).toBe(true)
  })

  it('arredonda as médias para duas casas', () => {
    const resultado = consolidar([notas(5), notas(4), notas(4)])
    expect(resultado.criterios[0].media).toBe(4.33)
    expect(resultado.pontuacaoTotal).toBe(4.33)
  })

  it('exatamente 50% em tudo atende à RN06', () => {
    // Médias de 2,5 em todos os critérios: 2 e 3 alternados entre dois avaliadores.
    const resultado = consolidar([notas(2, 3, 2, 3, 2), notas(3, 2, 3, 2, 3)])
    expect(resultado.criterios.every((c) => c.media === 2.5 && c.atingeMinimo)).toBe(true)
    expect(resultado.pontuacaoTotal).toBe(2.5)
    expect(resultado.atingeMinimoTotal).toBe(true)
    expect(resultado.atendeMinimos).toBe(true)
  })

  it('um critério logo abaixo de 50% reprova, mesmo com o total acima', () => {
    // Equipe: (2 + 2 + 3) / 3 = 2,33.
    const resultado = consolidar([notas(5, 5, 2, 5, 5), notas(5, 5, 2, 5, 5), notas(5, 5, 3, 5, 5)])
    const equipe = resultado.criterios.find((c) => c.id === 'equipe')
    expect(equipe).toMatchObject({ media: 2.33, minimo: 2.5, atingeMinimo: false })
    expect(resultado.atingeMinimoTotal).toBe(true)
    expect(resultado.atendeMinimos).toBe(false)
  })

  it('a comparação não usa a média arredondada', () => {
    // Sete avaliadores: 17 / 7 = 2,43 (abaixo) e 18 / 7 = 2,57 (acima).
    const abaixo = consolidar([notas(3), notas(3), notas(3), notas(2), notas(2), notas(2), notas(2)])
    expect(abaixo.criterios[0]).toMatchObject({ media: 2.43, atingeMinimo: false })
    expect(abaixo.atingeMinimoTotal).toBe(false)
    const acima = consolidar([notas(3), notas(3), notas(3), notas(3), notas(2), notas(2), notas(2)])
    expect(acima.criterios[0]).toMatchObject({ media: 2.57, atingeMinimo: true })
    expect(acima.atendeMinimos).toBe(true)
  })

  it('total abaixo de 50% reprova; todos os critérios caem junto, porque os pesos são iguais', () => {
    const resultado = consolidar([notas(2), notas(2), notas(3)])
    expect(resultado.pontuacaoTotal).toBe(2.33)
    expect(resultado.atingeMinimoTotal).toBe(false)
    expect(resultado.atendeMinimos).toBe(false)
  })

  it('limites da escala: tudo 0 e tudo 5', () => {
    expect(consolidar([notas(0), notas(0), notas(0)])).toMatchObject({ pontuacaoTotal: 0, atendeMinimos: false })
    expect(consolidar([notas(5), notas(5), notas(5)])).toMatchObject({ pontuacaoTotal: 5, atendeMinimos: true })
  })

  it('não consolida lista vazia', () => {
    expect(() => consolidar([])).toThrow()
  })

  it('usa a nota mínima do edital no total e a mesma proporção em cada critério', () => {
    const rubrica = { ...RUBRICA, pontuacaoMaxima: 10, pontuacaoMinimaAprovacao: 7 }
    const noLimite = consolidar([notas(3), notas(4)], rubrica)
    expect(noLimite).toMatchObject({ minimoTotal: 7, pontuacaoTotal: 7, atendeMinimos: true })
    expect(noLimite.criterios.every((criterio) => criterio.minimo === 3.5)).toBe(true)

    const abaixoEmEquipe = consolidar([notas(4, 4, 3, 4, 4)], rubrica)
    expect(abaixoEmEquipe).toMatchObject({ atingeMinimoTotal: true, atendeMinimos: false })
    expect(abaixoEmEquipe.criterios.find((criterio) => criterio.id === 'equipe')).toMatchObject({ atingeMinimo: false })
  })
})

describe('ResultadoService', () => {
  let plano: { id: string; status: StatusProposta } | null
  let designacoes: { avaliadorId: string; revogadoEm: Date | null; avaliador: { usuarioId: string; usuario: { nome: string } } }[]
  let finalizadas: AvaliacaoFinalizada[]
  let rascunhos: { avaliadorId: string }[]
  let decisoes: Record<string, unknown>[]

  const manager = {
    findOne: vi.fn(async (entidade: unknown) => {
      if (entidade === PlanoDeNegocio) return plano
      if (entidade === Decisao) return decisoes[0] ?? null
      return null
    }),
    find: vi.fn(async (entidade: unknown) => {
      if (entidade === DesignacaoAvaliador) return designacoes
      if (entidade === Avaliacao) return rascunhos
      return []
    }),
    exists: vi.fn(async () => decisoes.length > 0),
    create: vi.fn((_entidade: unknown, dados: Record<string, unknown>) => ({ ...dados })),
    save: vi.fn(async (linha: Record<string, unknown>) => {
      linha.id = 'd-1'
      linha.decididoEm = new Date('2026-11-13T12:00:00Z')
      decisoes.push(linha)
      return linha
    }),
  }
  const dataSource = {
    manager,
    transaction: vi.fn((executar: (m: EntityManager) => unknown) => executar(manager as unknown as EntityManager)),
  }
  const avaliacoes = { finalizadasDaProposta: vi.fn(async () => finalizadas) }
  const fluxo = { transicionar: vi.fn(async () => ({})) }
  const service = new ResultadoService(
    dataSource as unknown as DataSource,
    avaliacoes as unknown as AvaliacaoService,
    fluxo as unknown as FluxoService,
  )

  /** Designa `n` avaliadores; os primeiros `notasDe.length` já finalizaram. */
  function montarBanca(n: number, notasDe: Notas[], comRascunho: number[] = []) {
    designacoes = Array.from({ length: n }, (_, i) => ({
      avaliadorId: `av-${i + 1}`,
      revogadoEm: null,
      avaliador: { usuarioId: `u-${i + 1}`, usuario: { nome: `Avaliador ${i + 1}` } },
    }))
    finalizadas = notasDe.map((n, i) => ({
      id: `a-${i + 1}`,
      avaliadorId: `av-${i + 1}`,
      rubricaId: RUBRICA.id,
      notas: n,
      pontuacaoTotal: 4,
      parecer: `Parecer ${i + 1}`,
      finalizada: true,
      avaliadoEm: new Date('2026-11-12T12:00:00Z'),
      atualizadoEm: new Date('2026-11-12T12:00:00Z'),
    }))
    rascunhos = comRascunho.map((i) => ({ avaliadorId: `av-${i}` }))
  }

  beforeEach(() => {
    vi.clearAllMocks()
    plano = { id: 'p-1', status: S.EM_AVALIACAO }
    decisoes = []
    montarBanca(3, [notas(5, 3, 4, 4, 4), notas(4), notas(3, 5, 4, 4, 4)])
  })

  it('publica somente após registrar a decisão', async () => {
    await expect(service.publicar('p-1', marta)).rejects.toThrow(/registre a decisão/i)
    expect(fluxo.transicionar).not.toHaveBeenCalled()

    plano = { id: 'p-1', status: S.DECISAO_REGISTRADA }
    decisoes = [{ resultado: SELECIONADA }]
    await service.publicar('p-1', marta)
    expect(fluxo.transicionar).toHaveBeenCalledWith({ planoId: 'p-1', para: S.RESULTADO_PUBLICADO, usuario: marta }, manager)
  })

  it('impede a seleção quando a banca fica abaixo do mínimo configurado no edital', async () => {
    montarBanca(1, [notas(4)])
    const avaliacoesComRubrica = {
      ...avaliacoes,
      obterRubrica: vi.fn(async () => ({ ...RUBRICA, pontuacaoMinimaAprovacao: 4.5 })),
    }
    const resultado = new ResultadoService(
      dataSource as unknown as DataSource,
      avaliacoesComRubrica as unknown as AvaliacaoService,
      fluxo as unknown as FluxoService,
    )

    await expect(resultado.consultar('p-1')).resolves.toMatchObject({
      consolidado: { pontuacaoTotal: 4, minimoTotal: 4.5, atendeMinimos: false },
    })
    await expect(resultado.decidir('p-1', { decisao: SELECIONADA }, marta)).rejects.toThrow(/mínima exigida pelo edital/)
    expect(manager.save).not.toHaveBeenCalled()
  })

  it('restringe o resultado publicado ao empreendedor dono da proposta', async () => {
    const dono = { ...marta, id: 'dono', role: TipoUsuario.EMPREENDEDOR }
    manager.findOne.mockResolvedValueOnce(null)
    await expect(service.resultadoPublicado('p-1', dono)).rejects.toThrow(/não disponível/i)
    expect(manager.findOne).toHaveBeenCalledWith(PlanoDeNegocio, {
      where: { id: 'p-1', status: S.RESULTADO_PUBLICADO, empreendedor: { usuarioId: dono.id } },
    })
    plano = { id: 'p-1', status: S.RESULTADO_PUBLICADO }
    decisoes = [{ resultado: SELECIONADA, justificativa: 'Aprovada.', pontuacaoTotal: '4.20', avaliacoesUtilizadas: ['a-1'] }]
    await expect(service.resultadoPublicado('p-1', dono)).resolves.toEqual({
      resultado: SELECIONADA, justificativa: 'Aprovada.', pontuacaoTotal: 4.2,
    })
  })

  describe('consultar', () => {
    it('mostra notas e pareceres de quem finalizou e a consolidação', async () => {
      const resposta = await service.consultar('p-1')
      expect(resposta.avaliadores).toHaveLength(3)
      expect(resposta.avaliadores[0]).toMatchObject({
        usuarioId: 'u-1',
        nome: 'Avaliador 1',
        situacao: 'FINALIZADA',
        notas: notas(5, 3, 4, 4, 4),
        parecer: 'Parecer 1',
      })
      expect(resposta).toMatchObject({ finalizadas: 3, pendentes: 0, podeDecidir: true, impedimento: null, decisao: null })
      expect(resposta.consolidado?.pontuacaoTotal).toBe(4)
    })

    it('rascunho aparece como pendente, sem notas nem parecer, e fica fora do cálculo', async () => {
      montarBanca(5, [notas(4), notas(4), notas(4)], [4])
      const resposta = await service.consultar('p-1')
      expect(resposta.avaliadores.map((a) => a.situacao)).toEqual(['FINALIZADA', 'FINALIZADA', 'FINALIZADA', 'RASCUNHO', 'NAO_INICIADA'])
      expect(resposta.avaliadores[3]).toMatchObject({ notas: null, parecer: null, pontuacaoTotal: null })
      expect(resposta).toMatchObject({ finalizadas: 3, pendentes: 2, podeDecidir: false })
      expect(resposta.impedimento).toMatch(/2 avaliadores designados/)
      expect(resposta.consolidado?.pontuacaoTotal).toBe(4)
    })

    it('designação revogada sem avaliação não conta como pendente', async () => {
      montarBanca(4, [notas(4), notas(4), notas(4)])
      designacoes[3].revogadoEm = new Date()
      const resposta = await service.consultar('p-1')
      expect(resposta.avaliadores).toHaveLength(3)
      expect(resposta).toMatchObject({ pendentes: 0, podeDecidir: true })
    })

    it('sem avaliações finalizadas não há consolidação', async () => {
      montarBanca(3, [])
      const resposta = await service.consultar('p-1')
      expect(resposta).toMatchObject({ consolidado: null, finalizadas: 0, pendentes: 3, podeDecidir: false })
      expect(resposta.impedimento).toMatch(/de 1 a 7 avaliações finalizadas; a proposta tem 0/)
    })

    it('proposta fora da avaliação não pode ser decidida', async () => {
      plano = { id: 'p-1', status: S.EM_TRIAGEM }
      montarBanca(0, [])
      expect(await service.consultar('p-1')).toMatchObject({ podeDecidir: false, impedimento: 'A proposta não está em avaliação.' })
    })

    it('depois da decisão, devolve o que foi registrado', async () => {
      plano = { id: 'p-1', status: S.DECISAO_REGISTRADA }
      decisoes = [{
        resultado: NAO_SELECIONADA,
        justificativa: 'Mercado restrito.',
        pontuacaoTotal: '4.00',
        mediasPorCriterio: { inovacao: 4 },
        atendeMinimos: true,
        avaliacoesUtilizadas: ['a-1', 'a-2', 'a-3'],
        decididoPor: { id: 'u-marta', nome: 'Marta' },
        decididoEm: new Date('2026-11-13T12:00:00Z'),
      }]
      const resposta = await service.consultar('p-1')
      expect(resposta.podeDecidir).toBe(false)
      expect(resposta.impedimento).toMatch(/já foi registrada/)
      expect(resposta.decisao).toMatchObject({
        resultado: NAO_SELECIONADA,
        justificativa: 'Mercado restrito.',
        pontuacaoTotal: 4,
        decididoPor: { id: 'u-marta', nome: 'Marta' },
      })
    })

    it('proposta inexistente ou em rascunho responde 404', async () => {
      plano = null
      await expect(service.consultar('p-1')).rejects.toBeInstanceOf(NotFoundException)
      plano = { id: 'p-1', status: S.RASCUNHO }
      await expect(service.consultar('p-1')).rejects.toBeInstanceOf(NotFoundException)
    })
  })

  describe('decidir', () => {
    it('registra a seleção com pontuação, avaliações usadas e autor, e muda o status pelo fluxo', async () => {
      const resposta = await service.decidir('p-1', { decisao: SELECIONADA, justificativa: '  Boa proposta. ' }, marta)
      expect(decisoes[0]).toMatchObject({
        planoDeNegocioId: 'p-1',
        resultado: SELECIONADA,
        justificativa: 'Boa proposta.',
        rubricaId: RUBRICA.id,
        pontuacaoTotal: '4.00',
        mediasPorCriterio: { inovacao: 4, modeloNegocio: 4, equipe: 4, impacto: 4, viabilidade: 4 },
        atendeMinimos: true,
        avaliacoesUtilizadas: ['a-1', 'a-2', 'a-3'],
        decididoPorId: 'u-marta',
      })
      expect(resposta).toMatchObject({ resultado: SELECIONADA, pontuacaoTotal: 4, decididoPor: { id: 'u-marta', nome: 'Marta' } })
      expect(fluxo.transicionar).toHaveBeenCalledWith(
        { planoId: 'p-1', para: S.DECISAO_REGISTRADA, usuario: marta },
        manager,
      )
    })

    it('a justificativa não vai para o histórico de status', async () => {
      await service.decidir('p-1', { decisao: NAO_SELECIONADA, justificativa: 'Mercado restrito.' }, marta)
      expect(fluxo.transicionar.mock.calls[0]).toEqual([{ planoId: 'p-1', para: S.DECISAO_REGISTRADA, usuario: marta }, manager])
    })

    it('seleção aceita justificativa vazia; não seleção exige', async () => {
      await service.decidir('p-1', { decisao: SELECIONADA }, marta)
      expect(decisoes[0].justificativa).toBeNull()

      decisoes = []
      for (const justificativa of [undefined, null, '', '   ', '​']) {
        await expect(service.decidir('p-1', { decisao: NAO_SELECIONADA, justificativa }, marta)).rejects.toBeInstanceOf(BadRequestException)
      }
      expect(decisoes).toHaveLength(0)
      expect(fluxo.transicionar).toHaveBeenCalledTimes(1)
    })

    it('exatamente 50% pode ser selecionada', async () => {
      montarBanca(4, [notas(2, 3, 2, 3, 2), notas(3, 2, 3, 2, 3), notas(2, 3, 2, 3, 2), notas(3, 2, 3, 2, 3)])
      await service.decidir('p-1', { decisao: SELECIONADA }, marta)
      expect(decisoes[0]).toMatchObject({ pontuacaoTotal: '2.50', atendeMinimos: true })
    })

    it('abaixo do mínimo não pode ser selecionada, mas pode ser não selecionada', async () => {
      montarBanca(3, [notas(5, 5, 2, 5, 5), notas(5, 5, 2, 5, 5), notas(5, 5, 3, 5, 5)])
      await expect(service.decidir('p-1', { decisao: SELECIONADA }, marta)).rejects.toThrow(/pontuação mínima/)
      expect(decisoes).toHaveLength(0)
      expect(fluxo.transicionar).not.toHaveBeenCalled()

      await service.decidir('p-1', { decisao: NAO_SELECIONADA, justificativa: 'Equipe abaixo do mínimo.' }, marta)
      expect(decisoes[0]).toMatchObject({ resultado: NAO_SELECIONADA, atendeMinimos: false })
    })

    it('quem atinge os mínimos também pode ser não selecionada', async () => {
      await service.decidir('p-1', { decisao: NAO_SELECIONADA, justificativa: 'Fora do foco do edital.' }, marta)
      expect(decisoes[0]).toMatchObject({ resultado: NAO_SELECIONADA, atendeMinimos: true })
    })

    it('aceita uma avaliação finalizada', async () => {
      montarBanca(1, [notas(4)])
      await service.decidir('p-1', { decisao: SELECIONADA }, marta)
      expect(decisoes[0].avaliacoesUtilizadas).toHaveLength(1)
    })

    it('recusa sem nenhuma avaliação finalizada', async () => {
      montarBanca(1, [])
      await expect(service.decidir('p-1', { decisao: SELECIONADA }, marta)).rejects.toThrow(/de 1 a 7 avaliações/)
      expect(decisoes).toHaveLength(0)
    })

    it('aceita sete avaliações e recusa oito', async () => {
      montarBanca(7, Array.from({ length: 7 }, () => notas(4)))
      await service.decidir('p-1', { decisao: SELECIONADA }, marta)
      expect(decisoes[0].avaliacoesUtilizadas).toHaveLength(7)

      decisoes = []
      montarBanca(8, Array.from({ length: 8 }, () => notas(4)))
      await expect(service.decidir('p-1', { decisao: SELECIONADA }, marta)).rejects.toThrow(/de 1 a 7 avaliações/)
    })

    it('recusa enquanto houver avaliador designado sem avaliação enviada', async () => {
      montarBanca(4, [notas(4), notas(4), notas(4)], [4])
      await expect(service.decidir('p-1', { decisao: SELECIONADA }, marta)).rejects.toThrow(/1 avaliador designado/)
      expect(decisoes).toHaveLength(0)
      expect(fluxo.transicionar).not.toHaveBeenCalled()
    })

    it.each([S.SUBMETIDO, S.EM_TRIAGEM, S.PENDENTE_CORRECAO, S.REPROVADO_TRIAGEM, S.RESULTADO_PUBLICADO])(
      'recusa proposta em %s',
      async (status) => {
        plano = { id: 'p-1', status }
        await expect(service.decidir('p-1', { decisao: SELECIONADA }, marta)).rejects.toBeInstanceOf(ConflictException)
        expect(decisoes).toHaveLength(0)
      },
    )

    it('não registra uma segunda decisão', async () => {
      await service.decidir('p-1', { decisao: SELECIONADA }, marta)
      plano = { id: 'p-1', status: S.DECISAO_REGISTRADA }
      await expect(
        service.decidir('p-1', { decisao: NAO_SELECIONADA, justificativa: 'Mudei de ideia.' }, marta),
      ).rejects.toThrow(/já foi registrada/)
      expect(decisoes).toHaveLength(1)
    })

    it('dois registros simultâneos: o segundo recebe conflito, não erro interno', async () => {
      manager.save.mockRejectedValueOnce(new QueryFailedError('insert', [], Object.assign(new Error('duplicada'), { code: '23505' })))
      await expect(service.decidir('p-1', { decisao: SELECIONADA }, marta)).rejects.toBeInstanceOf(ConflictException)
      expect(fluxo.transicionar).not.toHaveBeenCalled()
    })

    it('se o fluxo recusar a transição, o erro é repassado', async () => {
      fluxo.transicionar.mockRejectedValueOnce(new ConflictException('Transição não permitida.'))
      await expect(service.decidir('p-1', { decisao: SELECIONADA }, marta)).rejects.toThrow(/Transição não permitida/)
    })

    it('proposta inexistente ou em rascunho responde 404', async () => {
      plano = null
      await expect(service.decidir('p-1', { decisao: SELECIONADA }, marta)).rejects.toBeInstanceOf(NotFoundException)
      plano = { id: 'p-1', status: S.RASCUNHO }
      await expect(service.decidir('p-1', { decisao: SELECIONADA }, marta)).rejects.toBeInstanceOf(NotFoundException)
    })
  })
})
