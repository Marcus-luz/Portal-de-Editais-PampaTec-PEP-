import { useState, type FormEvent } from 'react'
import { isAxiosError } from 'axios'
import { FiEye, FiEyeOff, FiLock, FiMail } from 'react-icons/fi'
import { FaGoogle } from 'react-icons/fa'
import { authErrorMessage, startGoogleLogin, type LoginCredentials } from './auth'
import { AlternarTema } from './layout/AlternarTema'

export function LoginPage({ onLogin, initialEmail = '' }: {
  onLogin: (credentials: LoginCredentials) => Promise<void>
  initialEmail?: string
}) {
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState(() =>
    new URLSearchParams(window.location.search).get('error') === 'google_auth_failed'
      ? 'Não foi possível entrar com o Google. Tente novamente.'
      : '',
  )
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    // O navegador pode preencher os campos sem disparar um evento de alteração.
    const campos = new FormData(event.currentTarget)
    const email = String(campos.get('email') ?? '').trim()
    const password = String(campos.get('password') ?? '')
    setError('')
    setSubmitting(true)
    try {
      await onLogin({ email, password })
    } catch (requestError) {
      setError(isAxiosError(requestError) && !requestError.response
        ? 'Não foi possível conectar ao servidor. Recarregue a página e tente novamente.'
        : authErrorMessage(requestError))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="login-shell">
      <div className="login-tema"><AlternarTema /></div>
      <section className="login-brand-panel" aria-label="Portal de Editais">
        <div className="login-brand-content">
          <p className="brand-kicker">Gestão pública e inovação</p>
          <div className="brand-lockup">
            <strong>Portal de Editais</strong>
            <span>Gestão de oportunidades</span>
          </div>
          <h2>Ideias que encontram oportunidades.</h2>
          <p>Um ambiente seguro para acompanhar editais, propostas e avaliações.</p>
        </div>
      </section>

      <section className="login-form-panel">
        <div className="login-form-wrap">
          <header className="login-heading">
            <p className="eyebrow">Portal de Editais</p>
            <h1 id="login-title">Bem-vindo de volta</h1>
            <p>Acesse sua conta para continuar na plataforma.</p>
          </header>
          <form onSubmit={handleSubmit} aria-labelledby="login-title">
            <div className="field-group">
              <label htmlFor="email">E-mail</label>
              <div className="input-shell">
                <FiMail aria-hidden="true" />
                <input id="email" name="email" type="email" autoComplete="username" defaultValue={initialEmail} placeholder="Insira seu e-mail" required />
              </div>
            </div>
            <div className="field-group">
              <label htmlFor="password">Senha</label>
              <div className="input-shell">
                <FiLock aria-hidden="true" />
                <input id="password" name="password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" placeholder="Digite sua senha" minLength={6} required />
                <button className="visibility-button" type="button" onClick={() => setShowPassword((current) => !current)} aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'} aria-pressed={showPassword}>
                  {showPassword ? <FiEyeOff /> : <FiEye />}
                </button>
              </div>
            </div>
            {error && <p className="error-message" role="alert">{error}</p>}
            <button className="primary-button" type="submit" disabled={submitting}>{submitting ? 'Entrando…' : 'Entrar'}</button>
          </form>
          <div className="login-divider"><span>ou continue com</span></div>
          <button className="google-button" type="button" onClick={startGoogleLogin}>
            <FaGoogle aria-hidden="true" />
            Entrar com Google
          </button>
          <p className="security-note">O token da sessão é protegido e não fica disponível ao JavaScript.</p>
        </div>
      </section>
    </main>
  )
}
