import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../api";
import { ManifestacaoForm } from "./ManifestacaoForm";

/* ------------------------------------------------------------------ */
/* Mock do axios                                                        */
/* ------------------------------------------------------------------ */

vi.mock("../api", () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
  },
}));

const apiGetMock = vi.mocked(api.get);
const apiPostMock = vi.mocked(api.post);

const editaisMock = [
  { id: "00000000-0000-0000-0000-000000000001", titulo: "Edital de Incubação 2024", numeroEdital: "001/2024", ano: 2024 },
];

function renderForm() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ManifestacaoForm />
    </QueryClientProvider>,
  );
}

/* ------------------------------------------------------------------ */
/* Testes                                                               */
/* ------------------------------------------------------------------ */

describe("ManifestacaoForm", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apiGetMock.mockResolvedValue({ data: editaisMock });
  });

  it("renderiza todos os campos obrigatórios com labels associadas", async () => {
    renderForm();

    expect(screen.getByLabelText(/nome do empreendedor/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/título da proposta/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/base tecnológica/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/edital/i)).toBeInTheDocument();
  });

  it("botão de envio está desabilitado quando o formulário está incompleto", async () => {
    renderForm();

    const botao = screen.getByRole("button", { name: /enviar proposta/i });
    expect(botao).toBeDisabled();
  });

  it("botão continua desabilitado quando apenas alguns campos estão preenchidos", async () => {
    renderForm();

    await userEvent.type(screen.getByLabelText(/nome do empreendedor/i), "João Silva");
    await userEvent.type(screen.getByLabelText(/título da proposta/i), "Minha Proposta");

    const botao = screen.getByRole("button", { name: /enviar proposta/i });
    expect(botao).toBeDisabled();
  });

  it("botão fica habilitado somente quando todos os campos estão preenchidos", async () => {
    renderForm();

    await waitFor(() =>
      expect(screen.getByRole("option", { name: /001\/2024/i })).toBeInTheDocument(),
    );

    await userEvent.type(screen.getByLabelText(/nome do empreendedor/i), "João Silva");
    await userEvent.type(screen.getByLabelText(/título da proposta/i), "Minha Proposta");
    await userEvent.type(screen.getByLabelText(/base tecnológica/i), "IA e IoT");
    await userEvent.selectOptions(
      screen.getByLabelText(/edital/i),
      editaisMock[0].id,
    );

    const botao = screen.getByRole("button", { name: /enviar proposta/i });
    expect(botao).not.toBeDisabled();
  });

  it("exibe toast de sucesso com texto e ícone após envio bem-sucedido", async () => {
    apiPostMock.mockResolvedValue({ data: {} });
    renderForm();

    await waitFor(() =>
      expect(screen.getByRole("option", { name: /001\/2024/i })).toBeInTheDocument(),
    );

    await userEvent.type(screen.getByLabelText(/nome do empreendedor/i), "João Silva");
    await userEvent.type(screen.getByLabelText(/título da proposta/i), "Minha Proposta");
    await userEvent.type(screen.getByLabelText(/base tecnológica/i), "IA e IoT");
    await userEvent.selectOptions(screen.getByLabelText(/edital/i), editaisMock[0].id);

    await userEvent.click(screen.getByRole("button", { name: /enviar proposta/i }));

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(/proposta registrada com sucesso/i),
    );
    expect(screen.getByRole("alert")).toHaveTextContent("✓");
  });

  it("exibe toast de erro com texto e ícone quando o envio falha", async () => {
    apiPostMock.mockRejectedValue(new Error("Network error"));
    renderForm();

    await waitFor(() =>
      expect(screen.getByRole("option", { name: /001\/2024/i })).toBeInTheDocument(),
    );

    await userEvent.type(screen.getByLabelText(/nome do empreendedor/i), "João Silva");
    await userEvent.type(screen.getByLabelText(/título da proposta/i), "Minha Proposta");
    await userEvent.type(screen.getByLabelText(/base tecnológica/i), "IA e IoT");
    await userEvent.selectOptions(screen.getByLabelText(/edital/i), editaisMock[0].id);

    await userEvent.click(screen.getByRole("button", { name: /enviar proposta/i }));

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(/erro ao enviar proposta/i),
    );
    expect(screen.getByRole("alert")).toHaveTextContent("✕");
  });
});
