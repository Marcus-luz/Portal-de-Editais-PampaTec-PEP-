import { QueryClient } from '@tanstack/react-query'

/**
 * Cliente de consultas do portal. `gcTime: 0` faz cada tela buscar os dados
 * de novo quando é aberta, em vez de reaproveitar o que ficou em memória de
 * uma visita anterior. Sem isso, voltar para uma tela mostrava o estado
 * antigo (um formulário sem o rascunho recém-salvo, o status de antes de uma
 * decisão) até a nova resposta chegar, e às vezes para sempre.
 *
 * Os testes usam esta mesma função, para exercitar a configuração real.
 */
export function criarQueryClient(opcoes: { retry?: boolean } = {}): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { gcTime: 0, ...(opcoes.retry === undefined ? {} : { retry: opcoes.retry }) },
    },
  })
}
