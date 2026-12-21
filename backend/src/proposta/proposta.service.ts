import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common'
import { createHash } from 'node:crypto'
import type { ReadStream } from 'node:fs'
import { DataSource, EntityManager, Not, QueryFailedError } from 'typeorm'
import type { AuthUser } from '../auth/auth.types'
import { AcessoDoAvaliadorService } from '../avaliadores/acesso.service'
import { aparar, semInvisiveis } from '../common/texto'
import { Documento } from '../database/entities/documento.entity'
import { Edital } from '../database/entities/edital.entity'
import { Empreendedor } from '../database/entities/empreendedor.entity'
import { HistoricoStatus } from '../database/entities/historico-status.entity'
import { Manifestacao } from '../database/entities/manifestacao.entity'
import { PlanoDeNegocio } from '../database/entities/plano-de-negocio.entity'
import {
  PotencialPoluidor,
  StatusProposta,
  TipoDocumento,
  TipoUsuario,
} from '../database/enums'
import { etapaDoStatus, ETAPAS, type Etapa } from '../fluxo/etapas'
import { FluxoService } from '../fluxo/fluxo.service'
import { ArmazenamentoService } from './armazenamento.service'
import { normalizarCpfCnpj } from './cpf-cnpj'
import {
  conferirRespostas,
  juntarRespostas,
  respostasQueFaltam,
  type Respostas,
} from './formulario'
import {
  DOCUMENTOS_OBRIGATORIOS,
  MAX_ARQUIVOS_POR_PROPOSTA,
  MAX_VERSOES_POR_DOCUMENTO,
  ROTULO_DO_DOCUMENTO,
  TAMANHO_MAXIMO_BYTES,
  identificarFormato,
} from './documentos'
import type { AtualizarPropostaDto } from './dto/atualizar-proposta.dto'
import type { CriarPropostaDto } from './dto/criar-proposta.dto'

/** Campos do arquivo recebido que o serviço usa (subconjunto do multer). */
export interface ArquivoEnviado {
  originalname: string
  size: number
  buffer: Buffer
}

export interface DocumentoDaProposta {
  id: string
  tipoDocumento: TipoDocumento
  versao: number
  nomeArquivo: string
  mimeType: string
  tamanhoBytes: number
  enviadoEm: Date
}

export interface ResumoDaProposta {
  id: string
  manifestacaoId: string
  titulo: string
  status: StatusProposta
  /** O empreendedor ainda pode alterar os campos e os documentos. */
  editavel: boolean
  edital: { id: string; numeroEdital: string; titulo: string } | null
  criadoEm: Date
  submetidoEm: Date | null
  atualizadoEm: Date
}

export interface DetalheDaProposta extends ResumoDaProposta {
  resumoExecutivo: string | null
  potencialPoluidor: PotencialPoluidor | null
  /** Respostas das demais perguntas do formulário, pela chave da pergunta. */
  respostas: Respostas
  /** Versão mais recente de cada tipo de documento. */
  documentos: DocumentoDaProposta[]
}

/** Linha do painel do gestor (RF05). */
export interface PropostaNoPainel {
  id: string
  titulo: string
  empreendedor: string
  edital: { id: string; numeroEdital: string; titulo: string } | null
  etapa: { id: Etapa; rotulo: string }
  status: StatusProposta
  submetidoEm: Date | null
  atualizadoEm: Date
}

export interface PaginaDePropostas {
  itens: PropostaNoPainel[]
  total: number
  pagina: number
  porPagina: number
}

/** Tamanho padrão e máximo da página do painel. */
export const PROPOSTAS_POR_PAGINA = 20
export const MAX_PROPOSTAS_POR_PAGINA = 100
/** Limite do número da página: acima disso o deslocamento não cabe no banco. */
export const MAX_PAGINA = 1_000_000

/** Status em que o empreendedor pode editar a proposta (decisão D6). */
const EDITAVEIS: readonly StatusProposta[] = [
  StatusProposta.RASCUNHO,
  StatusProposta.PENDENTE_CORRECAO,
]

function ehViolacaoDeUnicidade(erro: unknown): boolean {
  return (
    erro instanceof QueryFailedError &&
    (erro.driverError as { code?: string } | undefined)?.code === '23505'
  )
}

/**
 * Preenchimento e submissão da proposta (RF02). O status só muda pelo
 * FluxoService; este serviço valida as regras da submissão antes de chamá-lo.
 */
@Injectable()
export class PropostaService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly fluxoService: FluxoService,
    private readonly armazenamento: ArmazenamentoService,
    private readonly acessoDoAvaliador: AcessoDoAvaliadorService,
  ) {}

  /** Dados de empreendedor do usuário, ou `null` se ainda não informou. */
  async cadastroDoEmpreendedor(usuarioId: string) {
    const empreendedor = await this.dataSource.manager.findOne(Empreendedor, {
      where: { usuarioId },
    })
    if (!empreendedor) return null
    return {
      cpfCnpj: empreendedor.cpfCnpj,
      razaoSocial: empreendedor.razaoSocial,
      telefone: empreendedor.telefone,
    }
  }

  /** Cria o rascunho da proposta a partir de uma manifestação do usuário. */
  async criar(dto: CriarPropostaDto, usuario: AuthUser): Promise<DetalheDaProposta> {
    try {
      return await this.dataSource.transaction(async (manager) => {
        const manifestacao = await manager.findOne(Manifestacao, {
          where: { id: dto.manifestacaoId, usuarioId: usuario.id },
        })
        if (!manifestacao) {
          throw new NotFoundException('Manifestação não encontrada.')
        }
        const existente = await manager.findOne(PlanoDeNegocio, {
          where: { manifestacaoId: manifestacao.id },
        })
        if (existente) {
          throw new ConflictException('Esta manifestação já tem uma proposta.')
        }

        const empreendedor = await this.garantirEmpreendedor(manager, usuario.id, dto)
        const plano = await manager.save(
          manager.create(PlanoDeNegocio, {
            editalId: manifestacao.editalId,
            empreendedorId: empreendedor.id,
            manifestacaoId: manifestacao.id,
            titulo: manifestacao.tituloProposta,
            resumoExecutivo: null,
            potencialPoluidor: null,
            respostas: {},
            status: StatusProposta.RASCUNHO,
            submetidoEm: null,
          }),
        )
        return this.detalhar(manager, plano)
      })
    } catch (erro) {
      // Duas requisições simultâneas: a segunda esbarra nas chaves únicas.
      if (ehViolacaoDeUnicidade(erro)) {
        throw new ConflictException(
          'Não foi possível criar a proposta: registro duplicado. Atualize a página e tente de novo.',
        )
      }
      throw erro
    }
  }

  async listarDoUsuario(usuarioId: string): Promise<ResumoDaProposta[]> {
    const manager = this.dataSource.manager
    const empreendedor = await manager.findOne(Empreendedor, { where: { usuarioId } })
    if (!empreendedor) return []

    const planos = await manager.find(PlanoDeNegocio, {
      where: { empreendedorId: empreendedor.id },
      relations: { edital: true },
      order: { criadoEm: 'DESC' },
    })
    return planos.map((plano) => this.resumir(plano, plano.edital ?? null))
  }

  /**
   * Propostas enviadas, da mais recente para a mais antiga, para o painel do
   * gestor. Rascunho ainda não entrou no processo e não aparece.
   */
  async listarParaGestao(pagina: number, porPagina: number): Promise<PaginaDePropostas> {
    const valida =
      Number.isInteger(pagina) &&
      Number.isInteger(porPagina) &&
      pagina >= 1 &&
      pagina <= MAX_PAGINA &&
      porPagina >= 1 &&
      porPagina <= MAX_PROPOSTAS_POR_PAGINA
    if (!valida) {
      throw new BadRequestException(
        `Página inválida: use pagina de 1 a ${MAX_PAGINA} e porPagina de 1 a ${MAX_PROPOSTAS_POR_PAGINA}.`,
      )
    }
    const [planos, total] = await this.dataSource.manager.findAndCount(PlanoDeNegocio, {
      where: { status: Not(StatusProposta.RASCUNHO) },
      relations: { edital: true, empreendedor: { usuario: true } },
      order: { submetidoEm: 'DESC', id: 'ASC' },
      skip: (pagina - 1) * porPagina,
      take: porPagina,
    })

    const rotuloDaEtapa = new Map(ETAPAS.map((etapa) => [etapa.id, etapa.rotulo]))
    const itens = planos.map((plano) => {
      const etapa = etapaDoStatus(plano.status)
      const edital = plano.edital
      return {
        id: plano.id,
        titulo: plano.titulo,
        empreendedor: plano.empreendedor?.usuario?.nome ?? '',
        edital: edital
          ? { id: edital.id, numeroEdital: edital.numeroEdital, titulo: edital.titulo }
          : null,
        etapa: { id: etapa, rotulo: rotuloDaEtapa.get(etapa) ?? etapa },
        status: plano.status,
        submetidoEm: plano.submetidoEm,
        atualizadoEm: plano.atualizadoEm,
      }
    })
    return { itens, total, pagina, porPagina }
  }

  /** Dono da proposta, gestor (só depois do envio) ou avaliador designado. */
  async buscar(id: string, usuario: AuthUser): Promise<DetalheDaProposta> {
    const manager = this.dataSource.manager
    const plano = await this.exigirLeitura(manager, id, usuario)
    return this.detalhar(manager, plano)
  }

  /** Salva o rascunho; aceita campos em branco enquanto o status é RASCUNHO. */
  atualizar(
    id: string,
    dto: AtualizarPropostaDto,
    usuario: AuthUser,
  ): Promise<DetalheDaProposta> {
    return this.dataSource.transaction(async (manager) => {
      const plano = await this.exigirEdicao(manager, id, usuario)

      const titulo = dto.titulo === undefined ? plano.titulo : aparar(dto.titulo)
      const resumoExecutivo =
        dto.resumoExecutivo === undefined
          ? plano.resumoExecutivo
          : aparar(dto.resumoExecutivo ?? '') || null
      const potencialPoluidor =
        dto.potencialPoluidor === undefined
          ? plano.potencialPoluidor
          : dto.potencialPoluidor

      const conferidas = conferirRespostas(dto.respostas ?? {})
      if (conferidas.erros.length > 0) throw new BadRequestException(conferidas.erros)
      const respostas = juntarRespostas(plano.respostas ?? {}, conferidas.respostas)

      if (!titulo) throw new BadRequestException('Informe o nome da empresa ou do projeto.')
      // Proposta devolvida para ajuste já foi enviada: não volta a ter lacunas.
      if (plano.status !== StatusProposta.RASCUNHO) {
        const faltas = this.camposQueFaltam({ titulo, resumoExecutivo, potencialPoluidor, respostas })
        if (faltas.length > 0) throw new BadRequestException(faltas)
      }

      await manager.update(
        PlanoDeNegocio,
        { id },
        { titulo, resumoExecutivo, potencialPoluidor, respostas },
      )
      const atualizado = await manager.findOneOrFail(PlanoDeNegocio, { where: { id } })
      return this.detalhar(manager, atualizado)
    })
  }

  /**
   * Anexa um arquivo como nova versão do tipo informado. Versões anteriores
   * não são alteradas nem removidas (tabela somente de inserção).
   */
  async anexar(
    id: string,
    tipoDocumento: TipoDocumento,
    arquivo: ArquivoEnviado | undefined,
    usuario: AuthUser,
  ): Promise<DocumentoDaProposta> {
    if (!arquivo || arquivo.size === 0) {
      throw new BadRequestException('Selecione um arquivo.')
    }
    if (arquivo.size > TAMANHO_MAXIMO_BYTES) {
      throw new BadRequestException('O arquivo deve ter no máximo 10 MB.')
    }
    const formato = identificarFormato(arquivo.buffer)
    if (!formato) {
      throw new BadRequestException('Envie o arquivo em PDF, PNG ou JPEG.')
    }

    return this.dataSource.transaction(async (manager) => {
      // O bloqueio da proposta também serializa a numeração das versões.
      const plano = await this.exigirEdicao(manager, id, usuario)
      const enviados = await manager.find(Documento, { where: { planoDeNegocioId: id } })
      const doTipo = enviados.filter((documento) => documento.tipoDocumento === tipoDocumento)
      const ultimaVersao = Math.max(0, ...doTipo.map((documento) => documento.versao))

      // Os tetos contam os envios da rodada atual: num pedido de ajuste, só
      // o que foi enviado depois dele.
      const inicio = await this.inicioDaCorrecao(manager, plano)
      const daRodada = (lista: Documento[]) =>
        inicio ? lista.filter((documento) => documento.enviadoEm > inicio) : lista
      if (daRodada(doTipo).length >= MAX_VERSOES_POR_DOCUMENTO) {
        throw new ConflictException(
          `Este documento já foi enviado ${MAX_VERSOES_POR_DOCUMENTO} vezes nesta etapa, que é o limite. A última versão enviada continua valendo.`,
        )
      }
      if (daRodada(enviados).length >= MAX_ARQUIVOS_POR_PROPOSTA) {
        throw new ConflictException(
          `Esta proposta já recebeu ${MAX_ARQUIVOS_POR_PROPOSTA} arquivos nesta etapa, que é o limite. Os documentos já enviados continuam valendo.`,
        )
      }

      const caminho = await this.armazenamento.salvar(id, formato.extensao, arquivo.buffer)
      try {
        const documento = await manager.save(
          manager.create(Documento, {
            planoDeNegocioId: id,
            tipoDocumento,
            versao: ultimaVersao + 1,
            nomeArquivo: nomeSeguro(arquivo.originalname, formato.extensao),
            caminhoArmazenamento: caminho,
            mimeType: formato.mimeType,
            tamanhoBytes: String(arquivo.size),
            hashSha256: createHash('sha256').update(arquivo.buffer).digest('hex'),
            enviadoPorId: usuario.id,
          }),
        )
        return this.descreverDocumento(documento)
      } catch (erro) {
        await this.armazenamento.remover(caminho)
        throw erro
      }
    })
  }

  /** Conteúdo de um documento da proposta, para quem pode consultá-la. */
  async baixar(
    id: string,
    documentoId: string,
    usuario: AuthUser,
  ): Promise<{ documento: DocumentoDaProposta; conteudo: ReadStream }> {
    const manager = this.dataSource.manager
    await this.exigirLeitura(manager, id, usuario)
    const documento = await manager.findOne(Documento, {
      where: { id: documentoId, planoDeNegocioId: id },
    })
    if (!documento) throw new NotFoundException('Documento não encontrado.')
    return {
      documento: this.descreverDocumento(documento),
      conteudo: this.armazenamento.abrir(documento.caminhoArmazenamento),
    }
  }

  /**
   * Envia a proposta: RASCUNHO vira SUBMETIDO; PENDENTE_CORRECAO volta para
   * EM_TRIAGEM. Recusa o envio enquanto houver campo ou documento
   * obrigatório faltando, listando o que falta.
   */
  submeter(id: string, usuario: AuthUser): Promise<DetalheDaProposta> {
    return this.dataSource.transaction(async (manager) => {
      const plano = await this.exigirEdicao(manager, id, usuario)
      const documentos = await this.documentosAtuais(manager, id)

      const faltas = this.faltasParaSubmeter(plano, documentos)
      if (faltas.length > 0) throw new BadRequestException(faltas)

      if (!plano.submetidoEm) {
        await manager.update(PlanoDeNegocio, { id }, { submetidoEm: new Date() })
      }
      // Primeiro envio do rascunho, ou reenvio depois da correção pedida.
      const reenvio = plano.status === StatusProposta.PENDENTE_CORRECAO
      const para = reenvio ? StatusProposta.EM_TRIAGEM : StatusProposta.SUBMETIDO
      await this.fluxoService.transicionar({ planoId: id, para, usuario }, manager)

      const enviado = await manager.findOneOrFail(PlanoDeNegocio, { where: { id } })
      return this.detalhar(manager, enviado)
    })
  }

  private faltasParaSubmeter(
    plano: PlanoDeNegocio,
    documentos: DocumentoDaProposta[],
  ): string[] {
    const faltas = this.camposQueFaltam(plano)
    for (const tipo of DOCUMENTOS_OBRIGATORIOS) {
      if (!documentos.some((documento) => documento.tipoDocumento === tipo)) {
        faltas.push(`Anexe o documento: ${ROTULO_DO_DOCUMENTO[tipo]}.`)
      }
    }
    return faltas
  }

  /** Campos obrigatórios do formulário ainda em branco. */
  private camposQueFaltam(
    plano: Pick<PlanoDeNegocio, 'titulo' | 'resumoExecutivo' | 'potencialPoluidor' | 'respostas'>,
  ): string[] {
    const faltas: string[] = []
    if (!plano.titulo.trim()) faltas.push('Informe o nome da empresa ou do projeto.')
    if (!plano.resumoExecutivo?.trim()) faltas.push('Preencha o resumo executivo.')
    if (!plano.potencialPoluidor) faltas.push('Selecione o potencial poluidor.')
    return [...faltas, ...respostasQueFaltam(plano.respostas ?? {})]
  }

  /** Registro de empreendedor do usuário; criado na primeira proposta. */
  private async garantirEmpreendedor(
    manager: EntityManager,
    usuarioId: string,
    dto: CriarPropostaDto,
  ): Promise<Empreendedor> {
    const existente = await manager.findOne(Empreendedor, { where: { usuarioId } })
    if (existente) return existente

    if (!dto.cpfCnpj?.trim()) {
      throw new BadRequestException('Informe o CPF ou CNPJ para iniciar a proposta.')
    }
    const cpfCnpj = normalizarCpfCnpj(dto.cpfCnpj)
    if (!cpfCnpj) throw new BadRequestException('CPF ou CNPJ inválido.')
    if (await manager.findOne(Empreendedor, { where: { cpfCnpj } })) {
      throw new ConflictException('Este CPF ou CNPJ já está cadastrado em outra conta.')
    }

    return manager.save(
      manager.create(Empreendedor, {
        usuarioId,
        cpfCnpj,
        razaoSocial: dto.razaoSocial?.trim() || null,
        telefone: dto.telefone?.trim() || null,
        dataLimiteCnpj: null,
      }),
    )
  }

  /**
   * Proposta que o usuário pode consultar: empreendedor, só as suas; gestor,
   * todas as que já foram enviadas (rascunho ainda não entrou no processo);
   * avaliador, só as que lhe foram designadas.
   * O que o usuário não pode ver responde como inexistente.
   */
  private async exigirLeitura(
    manager: EntityManager,
    id: string,
    usuario: AuthUser,
    bloquear = false,
  ): Promise<PlanoDeNegocio> {
    const naoEncontrada = new NotFoundException('Proposta não encontrada.')
    // Avaliador: só com designação ativa para a proposta (RF09). A resposta
    // de quem não tem é 403, igual para proposta inexistente.
    const designacao =
      usuario.role === TipoUsuario.AVALIADOR
        ? await this.acessoDoAvaliador.exigirDesignacao(id, usuario, manager)
        : null
    const plano = await manager.findOne(PlanoDeNegocio, {
      where: { id },
      ...(bloquear ? { lock: { mode: 'pessimistic_write' as const } } : {}),
    })
    if (!plano) throw naoEncontrada
    if (designacao) return plano
    if (usuario.role === TipoUsuario.GESTOR) {
      if (plano.status === StatusProposta.RASCUNHO) throw naoEncontrada
      return plano
    }
    if (usuario.role !== TipoUsuario.EMPREENDEDOR) throw naoEncontrada

    const dono = await manager.findOne(Empreendedor, {
      where: { id: plano.empreendedorId },
    })
    if (dono?.usuarioId !== usuario.id) throw naoEncontrada
    return plano
  }

  /**
   * Proposta que o usuário pode alterar agora: só o dono, e só em RASCUNHO
   * ou PENDENTE_CORRECAO. A linha fica bloqueada até o fim da transação.
   */
  /** Data do pedido de ajuste em aberto; nulo fora da correção. */
  private async inicioDaCorrecao(
    manager: EntityManager,
    plano: PlanoDeNegocio,
  ): Promise<Date | null> {
    if (plano.status !== StatusProposta.PENDENTE_CORRECAO) return null
    const pedido = await manager.findOne(HistoricoStatus, {
      where: { planoDeNegocioId: plano.id },
      order: { alteradoEm: 'DESC' },
    })
    return pedido?.alteradoEm ?? null
  }

  private async exigirEdicao(
    manager: EntityManager,
    id: string,
    usuario: AuthUser,
  ): Promise<PlanoDeNegocio> {
    if (usuario.role !== TipoUsuario.EMPREENDEDOR) {
      throw new NotFoundException('Proposta não encontrada.')
    }
    const plano = await this.exigirLeitura(manager, id, usuario, true)
    if (!EDITAVEIS.includes(plano.status)) {
      throw new ConflictException(
        'A proposta já foi enviada e não pode ser alterada nesta etapa.',
      )
    }
    return plano
  }

  private async documentosAtuais(
    manager: EntityManager,
    planoId: string,
  ): Promise<DocumentoDaProposta[]> {
    const todos = await manager.find(Documento, {
      where: { planoDeNegocioId: planoId },
      order: { tipoDocumento: 'ASC', versao: 'DESC' },
    })
    // A lista vem com a versão mais nova de cada tipo primeiro.
    const atuais = new Map<TipoDocumento, Documento>()
    for (const documento of todos) {
      if (!atuais.has(documento.tipoDocumento)) {
        atuais.set(documento.tipoDocumento, documento)
      }
    }
    return [...atuais.values()].map((documento) => this.descreverDocumento(documento))
  }

  private async detalhar(
    manager: EntityManager,
    plano: PlanoDeNegocio,
  ): Promise<DetalheDaProposta> {
    const edital = await manager.findOne(Edital, { where: { id: plano.editalId } })
    return {
      ...this.resumir(plano, edital),
      resumoExecutivo: plano.resumoExecutivo,
      potencialPoluidor: plano.potencialPoluidor,
      respostas: plano.respostas ?? {},
      documentos: await this.documentosAtuais(manager, plano.id),
    }
  }

  private resumir(plano: PlanoDeNegocio, edital: Edital | null): ResumoDaProposta {
    return {
      id: plano.id,
      manifestacaoId: plano.manifestacaoId,
      titulo: plano.titulo,
      status: plano.status,
      editavel: EDITAVEIS.includes(plano.status),
      edital: edital
        ? { id: edital.id, numeroEdital: edital.numeroEdital, titulo: edital.titulo }
        : null,
      criadoEm: plano.criadoEm,
      submetidoEm: plano.submetidoEm,
      atualizadoEm: plano.atualizadoEm,
    }
  }

  private descreverDocumento(documento: Documento): DocumentoDaProposta {
    return {
      id: documento.id,
      tipoDocumento: documento.tipoDocumento,
      versao: documento.versao,
      nomeArquivo: documento.nomeArquivo,
      mimeType: documento.mimeType,
      tamanhoBytes: Number(documento.tamanhoBytes),
      enviadoEm: documento.enviadoEm,
    }
  }
}

/**
 * Nome a guardar no banco e devolver no download: sem caminho, sem
 * caracteres de controle e com a extensão do formato identificado.
 */
function nomeSeguro(original: string, extensao: string): string {
  // O multer entrega o nome em latin1; os navegadores enviam em UTF-8.
  // Se a conversão produzir caracteres inválidos, o nome não era UTF-8.
  const utf8 = Buffer.from(original, 'latin1').toString('utf8')
  const nome = semInvisiveis(utf8.includes('�') ? original : utf8)
    .replace(/^.*[\\/]/, '')
    .replace(/[\u0000-\u001f\u007f"<>:|?*]/g, '')
    .replace(/\.[^.]*$/, '')
    .trim()
    .slice(0, 200)
  return `${nome || 'documento'}${extensao}`
}
