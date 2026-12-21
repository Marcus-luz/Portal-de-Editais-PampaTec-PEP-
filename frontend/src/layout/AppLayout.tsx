import { useEffect, useRef, useState, type ReactNode } from 'react'
import { FiCalendar, FiClipboard, FiFileText, FiHome, FiLogOut, FiMenu, FiPlusSquare, FiUsers, FiX } from 'react-icons/fi'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import type { AuthUser, UserRole } from '../auth'
import { AlternarTema } from './AlternarTema'
import { Notificacoes } from './Notificacoes'

interface ItemDeMenu {
  para: string
  rotulo: string
  icone: ReactNode
  /** Papéis que veem o item; sem a lista, todos veem. */
  papeis?: UserRole[]
}

// Só entram no menu as telas que existem.
const MENU: ItemDeMenu[] = [
  { para: '/', rotulo: 'Início', icone: <FiHome /> },
  { para: '/minhas-propostas', rotulo: 'Minhas Propostas', icone: <FiFileText />, papeis: ['EMPREENDEDOR'] },
  { para: '/propostas', rotulo: 'Propostas', icone: <FiFileText />, papeis: ['GESTOR'] },
  { para: '/avaliacoes', rotulo: 'Propostas atribuídas', icone: <FiClipboard />, papeis: ['AVALIADOR'] },
  { para: '/nova-inscricao', rotulo: 'Nova Inscrição', icone: <FiPlusSquare />, papeis: ['EMPREENDEDOR'] },
  { para: '/editais', rotulo: 'Editais', icone: <FiCalendar />, papeis: ['EMPREENDEDOR', 'AVALIADOR'] },
  { para: '/gestao/editais', rotulo: 'Editais', icone: <FiCalendar />, papeis: ['GESTOR'] },
]

export const ROTULO_DO_PAPEL: Record<UserRole, string> = {
  EMPREENDEDOR: 'Empreendedor',
  GESTOR: 'Gestor',
  AVALIADOR: 'Avaliador',
}

const CONTAS_LOCAIS = [
  { rotulo: 'Gestor', email: 'gestor@demo.example' },
  { rotulo: 'Avaliador', email: 'avaliador@demo.example' },
]

function iniciais(nome: string): string {
  const partes = nome.trim().split(/\s+/).filter(Boolean)
  const letras = partes.length > 1 ? [partes[0], partes[partes.length - 1]] : partes
  return letras.map((parte) => parte[0]).join('').toUpperCase() || '?'
}

export function Marca() {
  return (
    <Link className="marca" to="/" aria-label="PampaTec, ir para o início">
      <span className="marca__portal">Portal de Editais</span>
      <span className="marca__nome">PampaTec</span>
      <span className="marca__sub">parque tecnológico do pampa</span>
    </Link>
  )
}

export function AppLayout({ user, onLogout, onSwitchAccount }: {
  user: AuthUser
  onLogout: () => Promise<void>
  onSwitchAccount: (email?: string) => Promise<void>
}) {
  const [encerrando, setEncerrando] = useState(false)
  const [menuMobileAberto, setMenuMobileAberto] = useState(false)
  const sidebarRef = useRef<HTMLElement>(null)
  const menuToggleRef = useRef<HTMLButtonElement>(null)
  const contas = ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname)
    ? CONTAS_LOCAIS.filter((conta) => conta.email !== user.email)
    : []

  async function executar(acao: () => Promise<void>) {
    setEncerrando(true)
    try {
      await acao()
    } catch {
      // O hook descarta a sessao local mesmo se a API estiver indisponivel.
      setEncerrando(false)
    }
  }

  useEffect(() => {
    if (!menuMobileAberto) return
    const overflowAnterior = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    sidebarRef.current?.querySelector<HTMLElement>('a, button')?.focus()
    const controlarTeclado = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        setMenuMobileAberto(false)
        return
      }
      if (event.key !== 'Tab' || !sidebarRef.current) return
      const elementos = Array.from(sidebarRef.current.querySelectorAll<HTMLElement>('a[href], button:not(:disabled)'))
        .filter((elemento) => elemento.offsetParent !== null)
      const primeiro = elementos[0]
      const ultimo = elementos.at(-1)
      if (event.shiftKey && document.activeElement === primeiro) {
        event.preventDefault()
        ultimo?.focus()
      } else if (!event.shiftKey && document.activeElement === ultimo) {
        event.preventDefault()
        primeiro?.focus()
      }
    }
    window.addEventListener('keydown', controlarTeclado)
    return () => {
      document.body.style.overflow = overflowAnterior
      window.removeEventListener('keydown', controlarTeclado)
      menuToggleRef.current?.focus()
    }
  }, [menuMobileAberto])

  function fecharMenuAoNavegar() {
    setMenuMobileAberto(false)
  }
  const itens = MENU.filter((item) => !item.papeis || item.papeis.includes(user.role))
  // A tela de uma proposta pertence à lista de onde cada perfil a abre.
  const emProposta = useLocation().pathname.startsWith('/propostas/')
  const listaDoPerfil = user.role === 'AVALIADOR' ? '/avaliacoes' : '/minhas-propostas'

  return (
    <div className="app-shell">
      <a className="skip-link" href="#conteudo-principal">Pular para o conteúdo principal</a>
      <button className="mobile-overlay" type="button" hidden={!menuMobileAberto} aria-label="Fechar menu lateral" onClick={fecharMenuAoNavegar} />
      <aside
        ref={sidebarRef}
        id="menu-lateral"
        className={`app-sidebar${menuMobileAberto ? ' app-sidebar--aberto' : ''}`}
        aria-label={menuMobileAberto ? 'Menu principal aberto' : undefined}
        role={menuMobileAberto ? 'dialog' : undefined}
        aria-modal={menuMobileAberto ? true : undefined}
      >
        <div className="app-sidebar__topo">
          <Marca />
          <button className="mobile-sidebar-close" type="button" aria-label="Fechar menu" onClick={fecharMenuAoNavegar}>
            <FiX aria-hidden="true" />
          </button>
        </div>
        <svg className="app-sidebar__traco" viewBox="0 0 240 36" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 36C76-8 141 51 240 0 165 66 85 3 0 36Z" fill="currentColor" />
        </svg>
        <nav aria-label="Menu principal">
          <ul className="app-menu">
            {itens.map((item) => (
              <li key={item.para}>
                <NavLink
                  to={item.para}
                  end={item.para === '/'}
                  className={({ isActive }) =>
                    isActive || (emProposta && item.para === listaDoPerfil)
                      ? 'app-menu__link active'
                      : 'app-menu__link'
                  }
                  onClick={fecharMenuAoNavegar}
                >
                  <span className="app-menu__icone" aria-hidden="true">{item.icone}</span>
                  {item.rotulo}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
        <svg className="app-sidebar__ondas" viewBox="0 0 240 128" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 0C57 5 76 45 137 49 181 53 210 35 240 41V128H0Z" />
          <path d="M0 49C98 82 155 8 240 7V128H0Z" />
        </svg>
      </aside>

      <div className="app-main">
        <header className="app-header">
          <button
            ref={menuToggleRef}
            className="mobile-menu-toggle"
            type="button"
            aria-controls="menu-lateral"
            aria-expanded={menuMobileAberto}
            aria-label={menuMobileAberto ? 'Fechar menu lateral' : 'Abrir menu lateral'}
            onClick={() => setMenuMobileAberto((aberto) => !aberto)}
          >
            {menuMobileAberto ? <FiX aria-hidden="true" /> : <FiMenu aria-hidden="true" />}
            <span>{menuMobileAberto ? 'Fechar menu' : 'Menu'}</span>
          </button>
          <div className="app-header__acoes">
            <AlternarTema />
            <Notificacoes usuario={user} />
            <details className="app-conta" onKeyDown={(event) => {
              if (event.key === 'Escape' && event.currentTarget.open) {
                event.currentTarget.open = false
                event.currentTarget.querySelector('summary')?.focus()
              }
            }} onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false
            }}>
              <summary className="app-usuario" aria-label={`Menu da conta de ${user.name}`}>
                <span className="app-usuario__avatar" aria-hidden="true">{iniciais(user.name)}</span>
                <span className="app-usuario__texto">
                  <strong>{user.name}</strong>
                  <span>({ROTULO_DO_PAPEL[user.role]})</span>
                </span>
              </summary>
              <div className="app-conta__acoes">
                <button type="button" disabled={encerrando} onClick={() => void executar(() => onSwitchAccount())}>
                  <FiUsers aria-hidden="true" /> Trocar conta
                </button>
                {contas.map((conta) => (
                  <button key={conta.email} type="button" disabled={encerrando}
                    onClick={() => void executar(() => onSwitchAccount(conta.email))}>
                    Entrar como {conta.rotulo}
                  </button>
                ))}
                <button type="button" disabled={encerrando} onClick={() => void executar(onLogout)}>
                  <FiLogOut aria-hidden="true" /> Sair
                </button>
              </div>
            </details>
          </div>
        </header>
        <main id="conteudo-principal" className="app-conteudo" tabIndex={-1}>
          <Outlet />
        </main>
        <footer className="app-rodape">
          <span>Inovação que transforma o Pampa, conecta ideias e gera impacto.</span>
          <span>PampaTec</span>
        </footer>
      </div>
    </div>
  )
}
