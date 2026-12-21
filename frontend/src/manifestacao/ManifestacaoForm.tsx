import { useEffect, useId, useRef, useState } from "react";
import { mensagensDeErro } from "../proposta/propostas";
import { api } from "../api";

/* ------------------------------------------------------------------ */
/* Tipos                                                                */
/* ------------------------------------------------------------------ */

interface Edital {
  id: string;
  titulo: string;
  numeroEdital: string;
  ano: number;
}

interface ManifestacaoPayload {
  nomeEmpreendedor: string;
  tituloProposta: string;
  baseTecnologica: string;
  editalId: string;
}

type ToastStatus = "success" | "error" | null;

interface Toast {
  status: ToastStatus;
  message: string;
}

/* ------------------------------------------------------------------ */
/* Toast acessível (texto + ícone + cor)                               */
/* ------------------------------------------------------------------ */

function ToastNotification({ toast, onClose }: { toast: Toast; onClose: () => void }) {
  const isSuccess = toast.status === "success";
  return (
    <div
      role="alert"
      aria-live="assertive"
      aria-atomic="true"
      className={`toast toast--${toast.status}`}
    >
      <span className="toast__icon" aria-hidden="true">
        {isSuccess ? "✓" : "✕"}
      </span>
      <span className="toast__text">{toast.message}</span>
      <button
        type="button"
        className="toast__close"
        onClick={onClose}
        aria-label="Fechar notificação"
      >
        ×
      </button>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Formulário                                                           */
/* ------------------------------------------------------------------ */

interface ManifestacaoFormProps {
  /** Nome sugerido no campo do empreendedor (o do usuário logado). */
  nomeInicial?: string;
  /** Edital já escolhido ao abrir o formulário. */
  editalInicial?: string;
  /** Chamado depois que a manifestação é registrada. */
  onRegistrada?: () => void;
}

export function ManifestacaoForm({
  nomeInicial = "",
  editalInicial = "",
  onRegistrada,
}: ManifestacaoFormProps = {}) {
  const baseId = useId();
  const id = (suffix: string) => `${baseId}-${suffix}`;

  const [nomeEmpreendedor, setNomeEmpreendedor] = useState(nomeInicial);
  const [tituloProposta, setTituloProposta] = useState("");
  const [baseTecnologica, setBaseTecnologica] = useState("");
  const [editalId, setEditalId] = useState(editalInicial);

  const [editais, setEditais] = useState<Edital[]>([]);
  const [carregandoEditais, setCarregandoEditais] = useState(true);

  const [enviando, setEnviando] = useState(false);
  const [toast, setToast] = useState<Toast>({ status: null, message: "" });

  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  /* Carrega editais ao montar */
  useEffect(() => {
    api
      .get<Edital[]>("/editais")
      .then(({ data }) => setEditais(data))
      .catch(() => {/* editais ficam vazios; select mostra opção padrão */})
      .finally(() => setCarregandoEditais(false));
  }, []);

  /* Auto-fecha o toast após 5 s */
  useEffect(() => {
    if (toast.status) {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      toastTimerRef.current = setTimeout(() => setToast({ status: null, message: "" }), 5000);
    }
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, [toast.status]);

  /* Valida todos os campos obrigatórios */
  const formularioValido =
    nomeEmpreendedor.trim() !== "" &&
    tituloProposta.trim() !== "" &&
    baseTecnologica.trim() !== "" &&
    editalId !== "";

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!formularioValido || enviando) return;

    setEnviando(true);
    const payload: ManifestacaoPayload = {
      nomeEmpreendedor: nomeEmpreendedor.trim(),
      tituloProposta: tituloProposta.trim(),
      baseTecnologica: baseTecnologica.trim(),
      editalId,
    };

    try {
      await api.post("/manifestacoes", payload);
      setToast({ status: "success", message: "Proposta registrada com sucesso!" });
      /* Limpa o formulário após envio bem-sucedido */
      setNomeEmpreendedor(nomeInicial);
      setTituloProposta("");
      setBaseTecnologica("");
      setEditalId("");
      onRegistrada?.();
    } catch (erro) {
      // Mostra o motivo informado pela API (edital encerrado, manifestação repetida).
      const [mensagem] = mensagensDeErro(erro, "Erro ao enviar proposta. Tente novamente.");
      setToast({ status: "error", message: mensagem });
    } finally {
      setEnviando(false);
    }
  }

  return (
    <section aria-labelledby="form-titulo" className="manifestacao-section card">
      <h2 id="form-titulo">Registrar Manifestação de Interesse</h2>

      {toast.status && (
        <ToastNotification
          toast={toast}
          onClose={() => setToast({ status: null, message: "" })}
        />
      )}

      <form onSubmit={handleSubmit} noValidate className="manifestacao-form">
        {/* Nome do Empreendedor */}
        <div className="form-field">
          <label htmlFor={id("nome")}>
            Nome do Empreendedor <span aria-hidden="true">*</span>
          </label>
          <input
            id={id("nome")}
            type="text"
            value={nomeEmpreendedor}
            onChange={(e) => setNomeEmpreendedor(e.target.value)}
            required
            aria-required="true"
            maxLength={200}
            placeholder="Nome completo do empreendedor"
          />
        </div>

        {/* Título da Proposta */}
        <div className="form-field">
          <label htmlFor={id("titulo")}>
            Título da Proposta <span aria-hidden="true">*</span>
          </label>
          <input
            id={id("titulo")}
            type="text"
            value={tituloProposta}
            onChange={(e) => setTituloProposta(e.target.value)}
            required
            aria-required="true"
            maxLength={255}
            placeholder="Título da ideia de negócio"
          />
        </div>

        {/* Base Tecnológica */}
        <div className="form-field">
          <label htmlFor={id("base")}>
            Base Tecnológica <span aria-hidden="true">*</span>
          </label>
          <textarea
            id={id("base")}
            value={baseTecnologica}
            onChange={(e) => setBaseTecnologica(e.target.value)}
            required
            aria-required="true"
            rows={4}
            maxLength={5000}
            placeholder="Descreva a tecnologia que sustenta sua proposta"
          />
        </div>

        {/* Edital */}
        <div className="form-field">
          <label htmlFor={id("edital")}>
            Edital <span aria-hidden="true">*</span>
          </label>
          <select
            id={id("edital")}
            value={editalId}
            onChange={(e) => setEditalId(e.target.value)}
            required
            aria-required="true"
            disabled={carregandoEditais}
          >
            <option value="">
              {carregandoEditais ? "Carregando editais…" : "Selecione um edital"}
            </option>
            {editais.map((edital) => (
              <option key={edital.id} value={edital.id}>
                {edital.numeroEdital} – {edital.titulo} ({edital.ano})
              </option>
            ))}
          </select>
        </div>

        <button
          type="submit"
          disabled={!formularioValido || enviando}
          aria-disabled={!formularioValido || enviando}
          className="botao botao--primario btn-submit"
        >
          {enviando ? "Enviando…" : "Enviar Proposta"}
        </button>
      </form>
    </section>
  );
}
