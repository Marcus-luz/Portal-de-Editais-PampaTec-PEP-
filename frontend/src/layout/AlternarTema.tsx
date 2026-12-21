import { useEffect, useState } from 'react'
import { FiMoon, FiSun } from 'react-icons/fi'

const CHAVE_TEMA = 'pampatec-tema'

export function AlternarTema() {
  const [escuro, setEscuro] = useState(() => document.documentElement.dataset.tema === 'escuro')

  useEffect(() => {
    function sincronizar(evento: StorageEvent) {
      if (evento.key !== CHAVE_TEMA && evento.key !== null) return
      const ativado = evento.newValue === 'escuro'
      document.documentElement.dataset.tema = ativado ? 'escuro' : 'claro'
      setEscuro(ativado)
    }

    window.addEventListener('storage', sincronizar)
    return () => window.removeEventListener('storage', sincronizar)
  }, [])

  function alternar() {
    const tema = escuro ? 'claro' : 'escuro'
    document.documentElement.dataset.tema = tema
    setEscuro(!escuro)
    try {
      localStorage.setItem(CHAVE_TEMA, tema)
    } catch {
      // O botão continua funcionando na aba atual sem armazenamento.
    }
  }

  return (
    <button
      className="tema-botao"
      type="button"
      aria-label="Modo escuro"
      aria-pressed={escuro}
      title={escuro ? 'Ativar modo claro' : 'Ativar modo escuro'}
      onClick={alternar}
    >
      {escuro ? <FiSun aria-hidden="true" /> : <FiMoon aria-hidden="true" />}
    </button>
  )
}
