import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useId, useState } from 'react'
import { FiCheckCircle, FiPlay, FiPlus, FiXCircle } from 'react-icons/fi'
import {
  TIPOS_DE_DOCUMENTO,
  buscarTriagem,
  formatarDataHora,
  iniciarTriagem,
  mensagensDeErro,
  registrarTriagem,
  type DecisaoDaTriagem,
  type PendenciaDaTriagem,
  type Proposta,
  type SecaoDoFormulario,
  type TipoDocumento,
} from './propostas'

const DECISOES: { valor: DecisaoDaTriagem; rotulo: string; descricao: string }[] = [
  { valor: 'APROVADA', rotulo: 'Aprovar', descricao: 'A proposta segue para a avaliação.' },
  {
    valor: 'AJUSTE_SOLICITADO',
    rotulo: 'Solicitar correção',
    descricao: 'A proposta volta para o empreendedor corrigir e reenviar.',
  },
  { valor: 'REPROVADA', rotulo: 'Reprovar', descricao: 'A proposta é encerrada e não segue no processo.' },
]

const ROTULO_DA_DECISAO: Record<DecisaoDaTriagem, string> = {
  APROVADA: 'Aprovada na triagem',
  AJUSTE_SOLICITADO: 'Correção solicitada',
  REPROVADA: 'Reprovada na triagem',
}

/** Pendência ainda não registrada: `alvo` é `campo:<chave>` ou `doc:<tipo>`. */
interface PendenciaNova {
  alvo: string
  descricao: string
}

/**
 * Triagem da proposta pelo gestor (RF06): checklist dos documentos,
 * conferência da base tecnológica (RN01) e decisão de aprovar, solicitar
 * correção (com as pendências) ou reprovar.
 */
export function Triagem({ proposta, secoes }: { proposta: Proposta; secoes: SecaoDoFormulario[] }) {
  const queryClient = useQueryClient()
  const baseId = useId()
  const [elegivel, setElegivel] = useState<'sim' | 'nao' | ''>('')
  const [decisao, setDecisao] = useState<DecisaoDaTriagem | ''>('')
  const [justificativa, setJustificativa] = useState('')
  const [pendencias, setPendencias] = useState<PendenciaNova[]>([])
  const [novoAlvo, setNovoAlvo] = useState('')
  const [novaDescricao, setNovaDescricao] = useState('')
  const [confirmando, setConfirmando] = useState(false)
  const [erros, setErros] = useState<string[]>([])

  const consulta = useQuery({
    queryKey: ['triagem', proposta.id],
    queryFn: () => buscarTriagem(proposta.id),
  })

  /** Nome de cada campo ou documento que pode receber pendência. */
  const alvos = new Map<string, string>([
    ...TIPOS_DE_DOCUMENTO.map(({ tipo, rotulo }) => [`doc:${tipo}`, rotulo] as const),
    ...secoes.flatMap((secao) =>
      secao.campos.map((campo) => [`campo:${campo.id}`, `${campo.rotulo} (${secao.titulo})`] as const),
    ),
  ])
  const solicitaCorrecao = decisao === 'AJUSTE_SOLICITADO'

  // A decisão muda o status: tudo o que a tela mostra é consultado de novo.
  const atualizarTela = () =>
    Promise.all(
      ['proposta', 'situacao', 'historico', 'triagem'].map((chave) =>
        queryClient.invalidateQueries({ queryKey: [chave, proposta.id] }),
      ),
    ).then(() => queryClient.invalidateQueries({ queryKey: ['painel-propostas'] }))
  const aoFalhar = (padrao: string) => (erro: unknown) => {
    setConfirmando(false)
    // Outro gestor pode ter movido a proposta: a mensagem fica na tela e a
    // situação atual é consultada de novo.
    setErros(mensagensDeErro(erro, padrao))
    void atualizarTela()
  }
  // Depois de registrar, o formulário volta ao início: a proposta pode
  // retornar para triagem (após o reenvio) com esta tela ainda aberta.
  const aoRegistrar = () => {
    setElegivel('')
    setDecisao('')
    setJustificativa('')
    setPendencias([])
    setNovoAlvo('')
    setNovaDescricao('')
    setConfirmando(false)
    return Promise.all([
      atualizarTela(),
      queryClient.invalidateQueries({ queryKey: ['notificacoes'] }),
    ])
  }

  const inicio = useMutation({
    mutationFn: () => iniciarTriagem(proposta.id),
    onMutate: () => setErros([]),
    onSuccess: atualizarTela,
    onError: aoFalhar('Não foi possível iniciar a triagem. Tente novamente.'),
  })
  const registro = useMutation({
    mutationFn: () =>
      registrarTriagem(proposta.id, {
        decisao: decisao as DecisaoDaTriagem,
        elegivelBaseTecnologica: elegivel === 'sim',
        justificativa: justificativa.trim() || null,
        ...(solicitaCorrecao
          ? {
              pendencias: pendencias.map(({ alvo, descricao }): PendenciaDaTriagem => {
                const [tipo, chave] = [alvo.slice(0, alvo.indexOf(':')), alvo.slice(alvo.indexOf(':') + 1)]
                return tipo === 'doc'
                  ? { tipoDocumento: chave as TipoDocumento, descricao }
                  : { campo: chave, descricao }
              }),
            }
          : {}),
      }),
    onMutate: () => setErros([]),
    onSuccess: aoRegistrar,
    onError: aoFalhar('Não foi possível registrar a decisão. Tente novamente.'),
  })

  const exigeJustificativa = decisao === 'AJUSTE_SOLICITADO' || decisao === 'REPROVADA'
  const pronta =
    elegivel !== '' &&
    decisao !== '' &&
    (!exigeJustificativa || justificativa.trim() !== '') &&
    (!solicitaCorrecao || pendencias.length > 0)
  const ocupado = inicio.isPending || registro.isPending

  function marcarElegibilidade(valor: 'sim' | 'nao') {
    setElegivel(valor)
    setConfirmando(false)
    // Proposta que não é de base tecnológica não pode ser aprovada (RN01).
    if (valor === 'nao' && decisao === 'APROVADA') setDecisao('')
  }

  function adicionarPendencia() {
    setPendencias((atuais) => [...atuais, { alvo: novoAlvo, descricao: novaDescricao.trim() }])
    setNovoAlvo('')
    setNovaDescricao('')
    setConfirmando(false)
  }

  const triagens = consulta.data?.triagens ?? []
  const exigencias = consulta.data?.exigencias ?? []
  return (
    <section id="triagem-proposta" tabIndex={-1} className="card triagem" aria-labelledby={`${baseId}-titulo`}>
      <h2 id={`${baseId}-titulo`}>Triagem</h2>

      {exigencias.length > 0 && (
        <div>
          <h3 className="triagem__subtitulo">Exigências documentais</h3>
          <ul className="checklist" aria-label="Exigências documentais">
            {exigencias.map((exigencia) => (
              <li key={exigencia.tipoDocumento} className={exigencia.atendida ? 'checklist__ok' : 'checklist__falta'}>
                <span aria-hidden="true">{exigencia.atendida ? <FiCheckCircle /> : <FiXCircle />}</span>
                <span>
                  <strong>{exigencia.rotulo}</strong> ({exigencia.obrigatorio ? 'obrigatório' : 'opcional'}):{' '}
                  {exigencia.documento
                    ? `enviado — ${exigencia.documento.nomeArquivo}, versão ${exigencia.documento.versao}`
                    : 'não enviado'}
                  {exigencia.comPendencia && ' · com pendência em aberto'}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {consulta.data?.baseTecnologica && (
        <dl className="dados dados--coluna">
          <div>
            <dt>Base tecnológica declarada na manifestação</dt>
            <dd className="texto-longo">{consulta.data.baseTecnologica}</dd>
          </div>
        </dl>
      )}

      {triagens.length > 0 && (
        <ol className="linha-do-tempo" aria-label="Triagens registradas">
          {triagens.map((triagem) => (
            <li key={triagem.id}>
              <strong>{ROTULO_DA_DECISAO[triagem.decisao]}</strong>
              <span>
                {formatarDataHora(triagem.realizadaEm)}
                {triagem.gestor && ` · ${triagem.gestor.nome}`} · Base tecnológica:{' '}
                {triagem.elegivelBaseTecnologica ? 'sim' : 'não'}
              </span>
              {triagem.justificativa && <p className="texto-longo">{triagem.justificativa}</p>}
              {triagem.pendencias.length > 0 && (
                <ul className="pendencias__lista">
                  {triagem.pendencias.map((pendencia) => (
                    <li key={pendencia.id}>
                      <strong>{pendencia.item}:</strong> {pendencia.descricao}
                      {pendencia.resolvidaEm && ' (conferida)'}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ol>
      )}

      {erros.length > 0 && (
        <div className="aviso aviso--erro" role="alert">
          {erros.length === 1 ? erros[0] : <ul>{erros.map((erro) => <li key={erro}>{erro}</li>)}</ul>}
        </div>
      )}

      {proposta.status === 'SUBMETIDO' && (
        <>
          <p className="formulario__texto">
            Confira os dados e os documentos acima. Ao iniciar a triagem, a proposta passa para "Em triagem"
            e o empreendedor vê que ela está em conferência.
          </p>
          <div className="formulario__acoes">
            <button className="botao botao--primario" type="button" disabled={ocupado} onClick={() => inicio.mutate()}>
              <FiPlay aria-hidden="true" />
              {inicio.isPending ? 'Iniciando…' : 'Iniciar triagem'}
            </button>
          </div>
        </>
      )}

      {proposta.status === 'PENDENTE_CORRECAO' && (
        <p className="formulario__texto">Aguardando o empreendedor corrigir e reenviar a proposta.</p>
      )}

      {proposta.status === 'EM_TRIAGEM' && (
        <form className="formulario" onSubmit={(evento) => evento.preventDefault()} noValidate>
          <fieldset className="opcoes">
            <legend>A proposta é de base tecnológica? <span aria-hidden="true">*</span></legend>
            <label>
              <input type="radio" name={`${baseId}-elegivel`} checked={elegivel === 'sim'} onChange={() => marcarElegibilidade('sim')} />
              Sim
            </label>
            <label>
              <input type="radio" name={`${baseId}-elegivel`} checked={elegivel === 'nao'} onChange={() => marcarElegibilidade('nao')} />
              Não
            </label>
          </fieldset>

          <fieldset className="opcoes opcoes--coluna">
            <legend>Decisão <span aria-hidden="true">*</span></legend>
            {DECISOES.map(({ valor, rotulo, descricao }) => {
              const bloqueada = valor === 'APROVADA' && elegivel === 'nao'
              return (
                <label key={valor} className={bloqueada ? 'opcoes__bloqueada' : undefined}>
                  <input
                    type="radio"
                    name={`${baseId}-decisao`}
                    checked={decisao === valor}
                    disabled={bloqueada}
                    onChange={() => { setDecisao(valor); setConfirmando(false) }}
                  />
                  <span>
                    <strong>{rotulo}</strong>
                    <small>
                      {bloqueada ? 'Indisponível: a proposta não é de base tecnológica.' : descricao}
                    </small>
                  </span>
                </label>
              )
            })}
          </fieldset>

          {solicitaCorrecao && (
            <fieldset className="pendencias">
              <legend>Pendências <span aria-hidden="true">*</span></legend>
              <p className="formulario__texto">
                Aponte cada campo ou documento que o empreendedor precisa corrigir. Ele vê esta lista.
              </p>
              {pendencias.length > 0 && (
                <ul className="documentos" aria-label="Pendências a registrar">
                  {pendencias.map((pendencia, indice) => (
                    <li key={`${pendencia.alvo}-${indice}`} className="documento">
                      <div className="documento__info">
                        <strong>{alvos.get(pendencia.alvo)}</strong>
                        <span>{pendencia.descricao}</span>
                      </div>
                      <div className="documento__acoes">
                        <button
                          className="botao botao--contorno"
                          type="button"
                          onClick={() => { setPendencias((atuais) => atuais.filter((_, i) => i !== indice)); setConfirmando(false) }}
                          aria-label={`Remover a pendência de ${alvos.get(pendencia.alvo)}`}
                        >
                          Remover
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              <div className="pendencias__nova">
                <div className="form-field">
                  <label htmlFor={`${baseId}-alvo`}>Campo ou documento</label>
                  <select id={`${baseId}-alvo`} value={novoAlvo} onChange={(e) => setNovoAlvo(e.target.value)}>
                    <option value="">Selecione</option>
                    <optgroup label="Documentos">
                      {TIPOS_DE_DOCUMENTO.map(({ tipo, rotulo }) => (
                        <option key={tipo} value={`doc:${tipo}`}>{rotulo}</option>
                      ))}
                    </optgroup>
                    {secoes.map((secao) => (
                      <optgroup key={secao.id} label={secao.titulo}>
                        {secao.campos.map((campo) => (
                          <option key={campo.id} value={`campo:${campo.id}`}>{campo.rotulo}</option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </div>
                <div className="form-field">
                  <label htmlFor={`${baseId}-descricao`}>O que corrigir</label>
                  <input
                    id={`${baseId}-descricao`}
                    type="text"
                    value={novaDescricao}
                    onChange={(e) => setNovaDescricao(e.target.value)}
                    maxLength={1000}
                  />
                </div>
                <button
                  className="botao botao--contorno"
                  type="button"
                  disabled={novoAlvo === '' || novaDescricao.trim() === '' || pendencias.length >= 30}
                  onClick={adicionarPendencia}
                >
                  <FiPlus aria-hidden="true" />
                  Adicionar pendência
                </button>
              </div>
            </fieldset>
          )}

          <div className="form-field">
            <label htmlFor={`${baseId}-justificativa`}>
              {exigeJustificativa ? 'Justificativa' : 'Observação (opcional)'}
              {exigeJustificativa && <span aria-hidden="true"> *</span>}
            </label>
            <small id={`${baseId}-justificativa-ajuda`}>
              {exigeJustificativa
                ? 'O empreendedor vê este texto. Diga, em geral, o motivo da correção ou da reprovação.'
                : 'Fica registrada no andamento da proposta.'}
            </small>
            <textarea
              id={`${baseId}-justificativa`}
              value={justificativa}
              onChange={(e) => { setJustificativa(e.target.value); setConfirmando(false) }}
              rows={4}
              maxLength={5000}
              aria-required={exigeJustificativa}
              aria-describedby={`${baseId}-justificativa-ajuda`}
            />
          </div>

          {confirmando ? (
            <>
              <p className="formulario__texto" role="status">
                <strong>Confirma a decisão?</strong> Ela fica registrada em seu nome e não pode ser desfeita.
              </p>
              <div className="formulario__acoes">
                <button className="botao botao--contorno" type="button" disabled={ocupado} onClick={() => setConfirmando(false)}>
                  Voltar
                </button>
                <button className="botao botao--primario" type="button" disabled={ocupado || !pronta} onClick={() => registro.mutate()}>
                  <FiCheckCircle aria-hidden="true" />
                  {registro.isPending ? 'Registrando…' : 'Confirmar decisão'}
                </button>
              </div>
            </>
          ) : (
            <div className="formulario__acoes">
              <button className="botao botao--primario" type="button" disabled={ocupado || !pronta} onClick={() => setConfirmando(true)}>
                Registrar decisão
              </button>
            </div>
          )}
        </form>
      )}
    </section>
  )
}
