import { useState } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { AppLayout } from './layout/AppLayout'
import { AtribuidasPage } from './pages/AtribuidasPage'
import { LoginPage } from './LoginPage'
import { EditaisPage } from './pages/EditaisPage'
import { GestaoEditaisPage } from './pages/GestaoEditaisPage'
import { IniciarPropostaPage } from './pages/IniciarPropostaPage'
import { InicioPage } from './pages/InicioPage'
import { MinhasPropostasPage } from './pages/MinhasPropostasPage'
import { NovaInscricaoPage } from './pages/NovaInscricaoPage'
import { PainelPage } from './pages/PainelPage'
import { PropostaPage } from './pages/PropostaPage'
import { useAuth } from './useAuth'

export default function App() {
  const { user, loading, login, logout } = useAuth()
  const [emailDaProximaConta, setEmailDaProximaConta] = useState('')

  async function trocarConta(email = '') {
    setEmailDaProximaConta(email)
    await logout()
  }
  if (loading) return <main className="status-screen">Carregando sessão…</main>

  if (!user) {
    return (
      <Routes>
        <Route path="/login" element={<LoginPage onLogin={login} initialEmail={emailDaProximaConta} />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    )
  }

  const empreendedor = user.role === 'EMPREENDEDOR'
  const gestor = user.role === 'GESTOR'
  const avaliador = user.role === 'AVALIADOR'
  return (
    <Routes>
      <Route element={<AppLayout user={user} onLogout={() => trocarConta()} onSwitchAccount={trocarConta} />}>
        <Route path="/" element={<InicioPage user={user} />} />
        <Route path="/editais" element={gestor ? <Navigate to="/gestao/editais" replace /> : <EditaisPage user={user} />} />
        {empreendedor && <Route path="/minhas-propostas" element={<MinhasPropostasPage />} />}
        {empreendedor && <Route path="/nova-inscricao" element={<NovaInscricaoPage user={user} />} />}
        {empreendedor && <Route path="/propostas/nova/:manifestacaoId" element={<IniciarPropostaPage />} />}
        {empreendedor && <Route path="/propostas/:id" element={<PropostaPage user={user} />} />}
        {gestor && <Route path="/propostas" element={<PainelPage />} />}
        {gestor && <Route path="/gestao/editais" element={<GestaoEditaisPage />} />}
        {gestor && <Route path="/propostas/:id" element={<PropostaPage user={user} />} />}
        {avaliador && <Route path="/avaliacoes" element={<AtribuidasPage />} />}
        {avaliador && <Route path="/propostas/:id" element={<PropostaPage user={user} />} />}
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
