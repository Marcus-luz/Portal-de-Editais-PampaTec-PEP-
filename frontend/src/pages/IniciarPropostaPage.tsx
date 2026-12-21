import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useId, useState, type FormEvent } from 'react'
import { FiArrowRight } from 'react-icons/fi'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { listarMinhasManifestacoes } from '../manifestacao/manifestacoes'
import { buscarCadastroDeEmpreendedor, criarProposta, mensagensDeErro } from '../proposta/propostas'

/**
 * Primeiro passo da proposta: confirma a manifestação de origem e, na
 * primeira proposta do usuário, pede os dados de empreendedor.
 */
export function IniciarPropostaPage() {
  const { manifestacaoId = '' } = useParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const baseId = useId()

  const manifestacoes = useQuery({ queryKey: ['minhas-manifestacoes'], queryFn: listarMinhasManifestacoes })
  const cadastro = useQuery({ queryKey: ['cadastro-empreendedor'], queryFn: buscarCadastroDeEmpreendedor })

  const [cpfCnpj, setCpfCnpj] = useState('')
  const [razaoSocial, setRazaoSocial] = useState('')
  const [telefone, setTelefone] = useState('')

  const criacao = useMutation({
    mutationFn: criarProposta,
    onSuccess: (proposta) => {
      queryClient.setQueryData(['proposta', proposta.id], proposta)
      void queryClient.invalidateQueries({ queryKey: ['minhas-propostas'] })
      void queryClient.invalidateQueries({ queryKey: ['cadastro-empreendedor'] })
      navigate(`/propostas/${proposta.id}`, { replace: true })
    },
  })

  if (manifestacoes.isPending || cadastro.isPending) {
    return <p className="aviso" role="status">Carregando…</p>
  }
  if (manifestacoes.isError || cadastro.isError) {
    return (
      <p className="aviso aviso--erro" role="alert">
        Não foi possível carregar os dados. Tente novamente em instantes.
      </p>
    )
  }

  const manifestacao = manifestacoes.data.find((item) => item.id === manifestacaoId)
  if (!manifestacao) {
    return (
      <p className="aviso aviso--erro" role="alert">
        Manifestação não encontrada. Volte para <Link to="/minhas-propostas">Minhas Propostas</Link>.
      </p>
    )
  }

  const precisaDoCadastro = cadastro.data === null

  function iniciar(evento: FormEvent) {
    evento.preventDefault()
    if (criacao.isPending) return
    criacao.mutate(
      precisaDoCadastro
        ? {
            manifestacaoId,
            cpfCnpj: cpfCnpj.trim(),
            razaoSocial: razaoSocial.trim() || undefined,
            telefone: telefone.trim() || undefined,
          }
        : { manifestacaoId },
    )
  }

  return (
    <section aria-labelledby="iniciar-titulo">
      <div className="pagina-cabecalho">
        <div>
          <h1 id="iniciar-titulo" className="pagina-titulo">Preencher proposta</h1>
          <p className="pagina-subtitulo">
            {manifestacao.tituloProposta}
            {manifestacao.edital && ` · Edital ${manifestacao.edital.numeroEdital}`}
          </p>
        </div>
      </div>

      <form className="card formulario" onSubmit={iniciar} noValidate>
        {criacao.isError && (
          <div className="aviso aviso--erro" role="alert">
            {mensagensDeErro(criacao.error, 'Não foi possível iniciar a proposta. Tente novamente.').join(' ')}
          </div>
        )}

        {precisaDoCadastro ? (
          <>
            <p className="formulario__texto">
              Antes de começar, informe seus dados de empreendedor. Eles valem para todas as suas
              propostas e só são pedidos uma vez.
            </p>
            <div className="form-field">
              <label htmlFor={`${baseId}-cpf`}>CPF ou CNPJ <span aria-hidden="true">*</span></label>
              <input
                id={`${baseId}-cpf`}
                type="text"
                inputMode="text"
                autoComplete="off"
                value={cpfCnpj}
                onChange={(e) => setCpfCnpj(e.target.value)}
                required
                aria-required="true"
                maxLength={18}
                placeholder="000.000.000-00"
              />
            </div>
            <div className="formulario__linha">
              <div className="form-field">
                <label htmlFor={`${baseId}-razao`}>Razão social (se já tiver empresa)</label>
                <input
                  id={`${baseId}-razao`}
                  type="text"
                  value={razaoSocial}
                  onChange={(e) => setRazaoSocial(e.target.value)}
                  maxLength={200}
                />
              </div>
              <div className="form-field">
                <label htmlFor={`${baseId}-telefone`}>Telefone</label>
                <input
                  id={`${baseId}-telefone`}
                  type="tel"
                  autoComplete="tel"
                  value={telefone}
                  onChange={(e) => setTelefone(e.target.value)}
                  maxLength={20}
                  placeholder="(55) 99999-9999"
                />
              </div>
            </div>
          </>
        ) : (
          <p className="formulario__texto">
            Vamos criar o rascunho da proposta. Você pode salvar e continuar depois; a proposta só
            é enviada quando você confirmar o envio.
          </p>
        )}

        <div className="formulario__acoes">
          <Link className="botao botao--contorno" to="/minhas-propostas">Voltar</Link>
          <button
            className="botao botao--primario"
            type="submit"
            disabled={criacao.isPending || (precisaDoCadastro && cpfCnpj.trim() === '')}
          >
            {criacao.isPending ? 'Criando…' : 'Iniciar preenchimento'}
            <FiArrowRight aria-hidden="true" />
          </button>
        </div>
      </form>
    </section>
  )
}
