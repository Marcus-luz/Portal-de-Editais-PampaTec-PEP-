/**
 * Validação de CPF e CNPJ pelos dígitos verificadores. O CNPJ aceita o
 * formato alfanumérico (letras nas doze primeiras posições), em vigor desde
 * julho de 2026.
 */

const PESOS_CNPJ = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]

function todosIguais(valor: string): boolean {
  return /^(.)\1+$/.test(valor)
}

function cpfValido(cpf: string): boolean {
  if (todosIguais(cpf)) return false
  const digito = (quantidade: number) => {
    let soma = 0
    for (let i = 0; i < quantidade; i++) {
      soma += Number(cpf[i]) * (quantidade + 1 - i)
    }
    return ((soma * 10) % 11) % 10
  }
  return digito(9) === Number(cpf[9]) && digito(10) === Number(cpf[10])
}

function cnpjValido(cnpj: string): boolean {
  if (todosIguais(cnpj)) return false
  const digito = (quantidade: number) => {
    const pesos = PESOS_CNPJ.slice(PESOS_CNPJ.length - quantidade)
    let soma = 0
    for (let i = 0; i < quantidade; i++) {
      // Letras valem o código ASCII menos 48 (A = 17, B = 18, ...).
      soma += (cnpj.charCodeAt(i) - 48) * pesos[i]
    }
    const resto = soma % 11
    return resto < 2 ? 0 : 11 - resto
  }
  return digito(12) === Number(cnpj[12]) && digito(13) === Number(cnpj[13])
}

/** Devolve o CPF ou CNPJ sem pontuação, ou `null` se o valor for inválido. */
export function normalizarCpfCnpj(valor: string): string | null {
  const limpo = valor.replace(/[.\-/\s]/g, '').toUpperCase()
  if (/^\d{11}$/.test(limpo)) return cpfValido(limpo) ? limpo : null
  if (/^[0-9A-Z]{12}\d{2}$/.test(limpo)) return cnpjValido(limpo) ? limpo : null
  return null
}
