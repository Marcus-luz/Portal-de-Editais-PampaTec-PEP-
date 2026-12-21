import {
  CAMPOS_EM_COLUNA,
  FORMULARIO,
  conferirRespostas,
  juntarRespostas,
  respostasQueFaltam,
} from './formulario'

const campos = FORMULARIO.flatMap((secao) => secao.campos)

describe('formulário do plano de negócio', () => {
  it('não repete chave de pergunta e toda escolha tem opções', () => {
    const ids = campos.map((campo) => campo.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const campo of campos.filter((c) => c.tipo === 'escolha')) {
      expect(campo.opcoes?.length).toBeGreaterThan(1)
    }
    for (const id of CAMPOS_EM_COLUNA) expect(ids).toContain(id)
  })

  it('apara o texto e trata resposta vazia como apagada', () => {
    expect(conferirRespostas({ canais: '  Venda direta ', concorrentes: '   ', custosFixos: null })).toEqual({
      respostas: { canais: 'Venda direta', concorrentes: null, custosFixos: null },
      erros: [],
    })
  })

  it('recusa pergunta desconhecida, inclusive as que têm coluna própria', () => {
    const { erros } = conferirRespostas({ titulo: 'X', status: 'RESULTADO_PUBLICADO', constructor: 'x' })
    expect(erros).toEqual([
      'Campo desconhecido: titulo.',
      'Campo desconhecido: status.',
      'Campo desconhecido: constructor.',
    ])
    expect(conferirRespostas(JSON.parse('{"__proto__":"x"}') as Record<string, unknown>).erros).toHaveLength(1)
  })

  it('resposta só com caracteres invisíveis conta como apagada', () => {
    expect(conferirRespostas({ canais: '\u200b\u200b \ufeff' }).respostas).toEqual({ canais: null })
    expect(respostasQueFaltam({ fontesDeReceita: '\u200b' })).toContain(
      'Preencha "Fontes de receita" (Plano Financeiro).',
    )
  })

  it('limita a lista de erros quando há muitos campos inválidos', () => {
    const muitos = Object.fromEntries(Array.from({ length: 500 }, (_, i) => ['k' + i, 'x']))
    const { erros } = conferirRespostas(muitos)
    expect(erros).toHaveLength(21)
    expect(erros.at(-1)).toMatch(/mais campos com problema/)
  })

  it('recusa valor que não é texto e texto acima do limite', () => {
    expect(conferirRespostas({ canais: { a: 1 } }).erros).toEqual(['Canais: valor inválido.'])
    expect(conferirRespostas({ canais: 'a'.repeat(5001) }).erros).toEqual([
      'Canais: use no máximo 5000 caracteres.',
    ])
    expect(conferirRespostas({ canais: 'a'.repeat(5000) }).erros).toEqual([])
  })

  it('o estágio de evolução aceita uma opção da lista ou um texto livre curto', () => {
    expect(conferirRespostas({ estagioDeEvolucao: 'Clientes pagando' }).erros).toEqual([])
    expect(conferirRespostas({ estagioDeEvolucao: 'Piloto com a prefeitura' }).erros).toEqual([])
    expect(conferirRespostas({ estagioDeEvolucao: 'a'.repeat(101) }).erros).toHaveLength(1)
  })

  it('junta as respostas novas às gravadas e remove a apagada', () => {
    expect(juntarRespostas({ canais: 'A', concorrentes: 'B' }, { concorrentes: null, custosFixos: 'C' })).toEqual({
      canais: 'A',
      custosFixos: 'C',
    })
  })

  it('lista as perguntas obrigatórias sem resposta, com a seção', () => {
    const obrigatorias = campos.filter(
      (campo) => campo.obrigatorio && !(CAMPOS_EM_COLUNA as readonly string[]).includes(campo.id),
    )
    expect(respostasQueFaltam({})).toHaveLength(obrigatorias.length)
    const todas = Object.fromEntries(obrigatorias.map((campo) => [campo.id, 'ok']))
    expect(respostasQueFaltam(todas)).toEqual([])
    expect(respostasQueFaltam({ ...todas, fontesDeReceita: '  ' })).toEqual([
      'Preencha "Fontes de receita" (Plano Financeiro).',
    ])
  })
})
