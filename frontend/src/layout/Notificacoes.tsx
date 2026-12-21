import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useId, useState } from 'react'
import { FiArrowUpRight, FiBell, FiCheckCircle, FiClipboard, FiFileText, FiUserCheck } from 'react-icons/fi'
import { Link } from 'react-router-dom'
import { api } from '../api'
import type { AuthUser } from '../auth'
import { formatarDataHora } from '../proposta/propostas'

const TIPOS = {
  PROPOSTA_RECEBIDA: {
    mensagem: 'Nova proposta recebida para triagem',
    secao: 'triagem-proposta',
    Icone: FiFileText,
  },
  PRONTA_PARA_DESIGNACAO: {
    mensagem: 'Proposta pronta para atribuir',
    secao: 'designacao-avaliadores',
    Icone: FiUserCheck,
  },
  AVALIACAO_ENVIADA: {
    mensagem: 'Nova avaliação recebida',
    secao: 'consolidacao-avaliacoes',
    Icone: FiClipboard,
  },
  PROPOSTA_ATRIBUIDA: {
    mensagem: 'Proposta atribuída para você avaliar',
    secao: 'avaliacao-proposta',
    Icone: FiFileText,
  },
  RESULTADO_PUBLICADO: {
    mensagem: 'O resultado da sua proposta foi publicado',
    secao: 'resultado-proposta',
    Icone: FiCheckCircle,
  },
}

interface Notificacao {
  id: string
  tipo: keyof typeof TIPOS
  propostaId: string
  titulo: string
  ocorreuEm: string
  lida: boolean
}

interface PaginaDeNotificacoes {
  itens: Notificacao[]
  naoLidas: number
  proximo: string | null
}

export function Notificacoes({ usuario }: { usuario: AuthUser }) {
  const tituloId = useId()
  const [aberto, setAberto] = useState(false)
  const cliente = useQueryClient()
  const chave = ['notificacoes', usuario.id, usuario.role]
  const consulta = useInfiniteQuery({
    queryKey: chave,
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) => {
      const { data } = await api.get<PaginaDeNotificacoes>('/notificacoes', {
        params: { antes: pageParam },
      })
      return data
    },
    getNextPageParam: (pagina) => pagina.proximo ?? undefined,
    refetchInterval: 30_000,
    retry: false,
  })
  const marcar = useMutation({
    mutationFn: (id: string) => api.patch(`/notificacoes/${encodeURIComponent(id)}/lida`),
    onSuccess: () => cliente.invalidateQueries({ queryKey: chave }),
  })
  const naoLidas = consulta.data?.pages[0]?.naoLidas ?? 0
  const itens = consulta.data?.pages.flatMap((pagina) => pagina.itens) ?? []
  const rotulo = naoLidas > 0
    ? `Notificações, ${naoLidas} ${naoLidas === 1 ? 'não lida' : 'não lidas'}`
    : 'Notificações'

  return (
    <details
      className="notificacoes"
      onToggle={(event) => {
        const expandido = event.currentTarget.open
        setAberto(expandido)
        if (expandido) void consulta.refetch({ cancelRefetch: false })
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !event.currentTarget.open) return
        event.preventDefault()
        event.currentTarget.open = false
        event.currentTarget.querySelector('summary')?.focus()
      }}
    >
      <summary className="notificacoes__sino" aria-label={rotulo} title="Notificações">
        <FiBell aria-hidden="true" />
        {naoLidas > 0 && <span className="notificacoes__contador" aria-hidden="true">{naoLidas > 99 ? '99+' : naoLidas}</span>}
      </summary>
      <section className="notificacoes__painel" aria-labelledby={tituloId} hidden={!aberto}>
        <header className="notificacoes__cabecalho">
          <h2 id={tituloId}>Notificações</h2>
          {naoLidas > 0 && <span className="etiqueta">{naoLidas} {naoLidas === 1 ? 'não lida' : 'não lidas'}</span>}
        </header>
        {consulta.isPending && <p className="notificacoes__mensagem" role="status">Carregando notificações…</p>}
        {consulta.isError && (
          <p className="notificacoes__mensagem" role="alert">
            Não foi possível atualizar as notificações.{' '}
            <button type="button" onClick={() => void consulta.refetch()}>Tentar novamente</button>
          </p>
        )}
        {consulta.isSuccess && itens.length === 0 && <p className="notificacoes__mensagem">Você ainda não tem notificações.</p>}
        {marcar.isError && <p className="notificacoes__mensagem" role="status">A notificação não pôde ser marcada como lida.</p>}
        {itens.length > 0 && (
          <ul className="notificacoes__lista">
            {itens.map((item) => {
              const { mensagem, secao, Icone } = TIPOS[item.tipo]
              return (
                <li key={item.id}>
                  <Link
                    className={item.lida ? 'notificacoes__item' : 'notificacoes__item notificacoes__item--nova'}
                    to={`/propostas/${item.propostaId}#${secao}`}
                    onClick={(event) => {
                      if (!item.lida) marcar.mutate(item.id)
                      const painel = event.currentTarget.closest('details')
                      if (painel) painel.open = false
                    }}
                  >
                    <span className="notificacoes__icone"><Icone aria-hidden="true" /></span>
                    <span className="notificacoes__texto">
                      <strong>{mensagem}</strong>
                      <span>{item.titulo}</span>
                      <time dateTime={item.ocorreuEm}>{formatarDataHora(item.ocorreuEm)}</time>
                      {!item.lida && <span className="visualmente-oculto">Não lida</span>}
                    </span>
                    <FiArrowUpRight className="notificacoes__seta" aria-hidden="true" />
                  </Link>
                </li>
              )
            })}
          </ul>
        )}
        {consulta.hasNextPage && (
          <button
            type="button"
            className="botao botao--contorno notificacoes__mais"
            disabled={consulta.isFetchingNextPage}
            onClick={() => void consulta.fetchNextPage()}
          >
            {consulta.isFetchingNextPage ? 'Carregando…' : 'Carregar mais'}
          </button>
        )}
      </section>
    </details>
  )
}
