import { BadRequestException } from '@nestjs/common'
import { PROFUNDIDADE_MAXIMA, SemByteNuloPipe } from './sem-byte-nulo.pipe'

describe('SemByteNuloPipe', () => {
  const pipe = new SemByteNuloPipe()
  const corpo = { type: 'body' as const }

  /** Listas umas dentro das outras, com um texto no fundo. */
  function aninhar(niveis: number): unknown {
    let valor: unknown = 'fundo'
    for (let i = 0; i < niveis; i++) valor = [valor]
    return valor
  }

  it('remove caracteres invisíveis de textos em qualquer nível do corpo', () => {
    const dados = {
      titulo: 'Pro​posta',
      respostas: { mercado: ['a‮b', { nota: 'c﻿d' }] },
      numero: 3,
      vazio: null,
    }
    expect(pipe.transform(dados, corpo)).toEqual({
      titulo: 'Proposta',
      respostas: { mercado: ['ab', { nota: 'cd' }] },
      numero: 3,
      vazio: null,
    })
  })

  it('remove também de parâmetros de rota e de consulta', () => {
    expect(pipe.transform('a​b', { type: 'param', data: 'id' })).toBe('ab')
    expect(pipe.transform({ busca: 'a​b' }, { type: 'query' })).toEqual({ busca: 'ab' })
  })

  it('continua recusando caractere que o banco não grava', () => {
    expect(() => pipe.transform({ titulo: 'a\u0000b' }, corpo)).toThrow(BadRequestException)
    expect(() => pipe.transform({ lista: [{ fundo: '\ud800' }] }, corpo)).toThrow('caractere inválido')
  })

  it('aceita dados até o limite de níveis e recusa além dele, sem erro interno', () => {
    expect(() => pipe.transform({ dados: aninhar(PROFUNDIDADE_MAXIMA - 1) }, corpo)).not.toThrow()
    expect(() => pipe.transform({ dados: aninhar(PROFUNDIDADE_MAXIMA) }, corpo)).toThrow('níveis demais')
    expect(() => pipe.transform({ dados: aninhar(50_000) }, corpo)).toThrow(BadRequestException)
  })

  it('recusa corpo ausente nas rotas que esperam um objeto', () => {
    expect(() => pipe.transform(undefined, corpo)).toThrow('JSON')
  })

  it('não mexe em valores que não vêm da requisição', () => {
    const arquivo = { originalname: 'a​b.pdf' }
    expect(pipe.transform(arquivo, { type: 'custom' })).toBe(arquivo)
    expect(arquivo.originalname).toBe('a​b.pdf')
  })
})
