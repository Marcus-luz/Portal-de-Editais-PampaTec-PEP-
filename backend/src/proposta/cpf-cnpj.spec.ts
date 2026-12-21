import { normalizarCpfCnpj } from './cpf-cnpj'

describe('normalizarCpfCnpj', () => {
  it('aceita CPF válido, com ou sem pontuação', () => {
    expect(normalizarCpfCnpj('529.982.247-25')).toBe('52998224725')
    expect(normalizarCpfCnpj('52998224725')).toBe('52998224725')
  })

  it('aceita CNPJ numérico e alfanumérico', () => {
    expect(normalizarCpfCnpj('11.222.333/0001-81')).toBe('11222333000181')
    expect(normalizarCpfCnpj('12.abc.345/01de-35')).toBe('12ABC34501DE35')
  })

  it('recusa dígito verificador errado', () => {
    expect(normalizarCpfCnpj('529.982.247-26')).toBeNull()
    expect(normalizarCpfCnpj('11.222.333/0001-80')).toBeNull()
  })

  it('recusa sequências repetidas e tamanhos errados', () => {
    expect(normalizarCpfCnpj('111.111.111-11')).toBeNull()
    expect(normalizarCpfCnpj('00000000000000')).toBeNull()
    expect(normalizarCpfCnpj('1234')).toBeNull()
    expect(normalizarCpfCnpj('')).toBeNull()
  })
})
