import type { ReactNode } from 'react'
import { FiArrowRight, FiCalendar, FiEdit, FiFileText, FiList } from 'react-icons/fi'
import { Link } from 'react-router-dom'
import type { AuthUser } from '../auth'

interface Acao {
  para: string
  titulo: string
  descricao: string
  botao: string
  icone: ReactNode
}

const ACOES_DO_EMPRENDEDOR: Acao[] = [
  { para: '/nova-inscricao', titulo: 'Nova inscrição', descricao: 'Registre seu interesse em um edital e comece uma proposta.', botao: 'Iniciar inscrição', icone: <FiEdit /> },
  { para: '/minhas-propostas', titulo: 'Minhas propostas', descricao: 'Acompanhe o andamento e veja se há alguma ação para você.', botao: 'Ver propostas', icone: <FiList /> },
  { para: '/editais', titulo: 'Editais', descricao: 'Consulte oportunidades, modalidades e prazos de inscrição.', botao: 'Explorar editais', icone: <FiCalendar /> },
]

const ACOES_DO_GESTOR: Acao[] = [
  { para: '/propostas', titulo: 'Propostas', descricao: 'Acompanhe as propostas enviadas, suas etapas e ações pendentes.', botao: 'Ver propostas', icone: <FiList /> },
  { para: '/gestao/editais', titulo: 'Editais', descricao: 'Crie chamadas, atualize informações e controle inscrições.', botao: 'Ver editais', icone: <FiCalendar /> },
]

const ACOES_DO_AVALIADOR: Acao[] = [
  { para: '/avaliacoes', titulo: 'Propostas atribuídas', descricao: 'Consulte suas avaliações e acompanhe o que ainda está pendente.', botao: 'Ver propostas', icone: <FiFileText /> },
  { para: '/editais', titulo: 'Editais', descricao: 'Conheça as chamadas e oportunidades disponíveis no portal.', botao: 'Ver editais', icone: <FiCalendar /> },
]

export function InicioPage({ user }: { user: AuthUser }) {
  const primeiroNome = user.name.trim().split(/\s+/)[0]
  const empreendedor = user.role === 'EMPREENDEDOR'
  const acoes = empreendedor ? ACOES_DO_EMPRENDEDOR : user.role === 'GESTOR' ? ACOES_DO_GESTOR : ACOES_DO_AVALIADOR
  const descricao = empreendedor
    ? 'Encontre oportunidades, acompanhe suas inscrições e avance no seu projeto.'
    : user.role === 'GESTOR'
      ? 'Acompanhe as propostas e administre as oportunidades do PampaTec.'
      : 'Acesse suas avaliações e acompanhe as propostas atribuídas a você.'

  return (
    <section className="pagina-inicio" aria-labelledby="inicio-titulo">
      <div className="inicio-hero">
        <div className="inicio-hero__copy">
          <p className="inicio-hero__eyebrow">Parque Tecnológico do Pampa</p>
          <p className="inicio-saudacao">Olá, <strong>{primeiroNome}</strong>!</p>
          <h1 id="inicio-titulo" className="inicio-titulo">Bem-vindo ao portal <span>PampaTec</span>.</h1>
          <p className="inicio-subtitulo">{descricao}</p>
        </div>
        <div className="inicio-hero__arte" aria-hidden="true">
          <span className="inicio-hero__orb inicio-hero__orb--um" />
          <span className="inicio-hero__orb inicio-hero__orb--dois" />
          <FiArrowRight />
        </div>
      </div>

      <div className="inicio-secao__cabecalho">
        <div>
          <h2>{empreendedor ? 'Por onde você quer começar?' : 'Acesso rápido'}</h2>
          <p>Escolha uma área para continuar.</p>
        </div>
      </div>
      <ul className={`acoes${acoes.length === 1 ? ' acoes--unica' : ''}`}>
        {acoes.map((acao) => (
          <li key={acao.para} className="acao-card">
            <div className="acao-card__cabecalho">
              <div className="acao-card__figura" aria-hidden="true">{acao.icone}</div>
              <span className="acao-card__indicador" aria-hidden="true"><FiArrowRight /></span>
            </div>
            <h3>{acao.titulo}</h3>
            <p>{acao.descricao}</p>
            <Link className="acao-card__link" to={acao.para}>
              {acao.botao}<FiArrowRight aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
