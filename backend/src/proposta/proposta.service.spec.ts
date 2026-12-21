import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common'
import type { DataSource, EntityManager } from 'typeorm'
import type { AuthUser } from '../auth/auth.types'
import type { AcessoDoAvaliadorService } from '../avaliadores/acesso.service'
import { Documento } from '../database/entities/documento.entity'
import { Edital } from '../database/entities/edital.entity'
import { Empreendedor } from '../database/entities/empreendedor.entity'
import { Manifestacao } from '../database/entities/manifestacao.entity'
import { PlanoDeNegocio } from '../database/entities/plano-de-negocio.entity'
import {
  PotencialPoluidor,
  StatusProposta,
  TipoDocumento,
  TipoUsuario,
} from '../database/enums'
import type { FluxoService } from '../fluxo/fluxo.service'
import type { ArmazenamentoService } from './armazenamento.service'
import { PropostaService } from './proposta.service'
import { MAX_ARQUIVOS_POR_PROPOSTA, MAX_VERSOES_POR_DOCUMENTO } from './documentos'
import { HistoricoStatus } from '../database/entities/historico-status.entity'

const S = StatusProposta
const dono: AuthUser = { id: 'u-dono', email: 'd@x.com', name: 'D', role: TipoUsuario.EMPREENDEDOR }
const outro: AuthUser = { id: 'u-outro', email: 'o@x.com', name: 'O', role: TipoUsuario.EMPREENDEDOR }
const gestor: AuthUser = { id: 'u-gestor', email: 'g@x.com', name: 'G', role: TipoUsuario.GESTOR }

const CPF = '529.982.247-25'
const PDF = Buffer.from('%PDF-1.4 conteúdo')
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])

/** Respostas de todas as perguntas obrigatórias guardadas em `respostas`. */
const RESPOSTAS = {
  empreendedores: 'Ana e Bruno',
  propostaDeValor: 'Reduz o consumo de água',
  segmentoDeClientes: 'Produtores rurais',
  atividadesChave: 'Desenvolvimento e suporte',
  solucaoProposta: 'Sensores e aplicativo',
  estagioDeEvolucao: 'Protótipo desenvolvido',
  impactoAmbiental: 'Economia de recursos hídricos',
  formacaoDosSocios: 'Engenharia de Software',
  fontesDeReceita: 'Assinatura mensal',
  estruturaDeCustos: 'Equipe e hardware',
}
const COMPLETA = { resumoExecutivo: 'Resumo', potencialPoluidor: 'BAIXO', respostas: RESPOSTAS }

type Linha = Record<string, unknown>
const ENTIDADE = Symbol('entidade')

/** Banco em memória com o subconjunto do EntityManager usado pelo serviço. */
function criarBanco() {
  const tabelas = new Map<unknown, Linha[]>()
  let sequencia = 0
  const linhas = (entidade: unknown) => {
    if (!tabelas.has(entidade)) tabelas.set(entidade, [])
    return tabelas.get(entidade)!
  }
  const casa = (linha: Linha, where: Linha = {}) =>
    Object.entries(where).every(([campo, valor]) => linha[campo] === valor)
  const buscar = (entidade: unknown, where?: Linha) => {
    const achadas = linhas(entidade).filter((linha) => casa(linha, where))
    // Mesma ordem pedida pelo serviço: tipo crescente, versão decrescente.
    return entidade === Documento
      ? [...achadas].sort(
          (a, b) =>
            String(a.tipoDocumento).localeCompare(String(b.tipoDocumento)) ||
            Number(b.versao) - Number(a.versao),
        )
      : achadas
  }

  const manager = {
    findOne: vi.fn(async (entidade: unknown, opcoes: { where?: Linha }) =>
      buscar(entidade, opcoes.where)[0] ?? null,
    ),
    findOneOrFail: vi.fn(async (entidade: unknown, opcoes: { where?: Linha }) =>
      buscar(entidade, opcoes.where)[0],
    ),
    find: vi.fn(async (entidade: unknown, opcoes: { where?: Linha }) =>
      buscar(entidade, opcoes.where),
    ),
    // Usado só pelo painel: tudo que não é rascunho, na ordem pedida, paginado.
    findAndCount: vi.fn(async (entidade: unknown, opcoes: { skip: number; take: number }) => {
      const enviadas = linhas(entidade)
        .filter((linha) => linha.status !== 'RASCUNHO')
        .sort((a, b) => Number(b.submetidoEm) - Number(a.submetidoEm))
      return [enviadas.slice(opcoes.skip, opcoes.skip + opcoes.take), enviadas.length]
    }),
    count: vi.fn(async (entidade: unknown, opcoes: { where?: Linha }) =>
      buscar(entidade, opcoes.where).length,
    ),
    create: vi.fn((entidade: unknown, dados: Linha) => ({ ...dados, [ENTIDADE]: entidade })),
    save: vi.fn(async (linha: Linha & { [ENTIDADE]?: unknown }) => {
      const agora = new Date()
      Object.assign(linha, { id: `id-${++sequencia}`, criadoEm: agora, atualizadoEm: agora, enviadoEm: agora })
      linhas(linha[ENTIDADE]).push(linha)
      return linha
    }),
    update: vi.fn(async (entidade: unknown, where: Linha, dados: Linha) => {
      for (const linha of buscar(entidade, where)) Object.assign(linha, dados)
    }),
  }
  const inserir = <T extends Linha>(entidade: unknown, linha: T): T => {
    linhas(entidade).push(linha)
    return linha
  }
  return { manager, inserir, linhas }
}

describe('PropostaService', () => {
  let banco: ReturnType<typeof criarBanco>
  let service: PropostaService
  const fluxo = { transicionar: vi.fn() }
  // A verificação de designação tem testes próprios; aqui ela é simulada.
  const acesso = { exigirDesignacao: vi.fn() }
  const armazenamento = {
    salvar: vi.fn(async (pasta: string, extensao: string) => `${pasta}/arquivo${extensao}`),
    remover: vi.fn(async () => undefined),
    abrir: vi.fn(() => 'conteudo'),
  }

  beforeEach(() => {
    vi.clearAllMocks()
    banco = criarBanco()
    const dataSource = {
      manager: banco.manager,
      transaction: (executar: (m: EntityManager) => unknown) =>
        executar(banco.manager as unknown as EntityManager),
    }
    // O fluxo real muda o status; aqui basta refletir a mudança no banco.
    fluxo.transicionar.mockImplementation(async ({ planoId, para }) => {
      await banco.manager.update(PlanoDeNegocio, { id: planoId }, { status: para })
    })
    service = new PropostaService(
      dataSource as unknown as DataSource,
      fluxo as unknown as FluxoService,
      armazenamento as unknown as ArmazenamentoService,
      acesso as unknown as AcessoDoAvaliadorService,
    )

    banco.inserir(Edital, { id: 'ed-1', numeroEdital: '001/2026', titulo: 'Edital' })
    banco.inserir(Manifestacao, {
      id: 'man-1',
      usuarioId: dono.id,
      editalId: 'ed-1',
      tituloProposta: 'Irrigação inteligente',
    })
  })

  function empreendedorDoDono() {
    return banco.inserir(Empreendedor, { id: 'emp-1', usuarioId: dono.id, cpfCnpj: '52998224725' })
  }
  function proposta(status: StatusProposta, campos: Linha = {}) {
    empreendedorDoDono()
    return banco.inserir(PlanoDeNegocio, {
      id: 'p-1',
      editalId: 'ed-1',
      empreendedorId: 'emp-1',
      manifestacaoId: 'man-1',
      titulo: 'Irrigação inteligente',
      resumoExecutivo: null,
      potencialPoluidor: null,
      respostas: {},
      status,
      submetidoEm: null,
      ...campos,
    })
  }
  function documento(tipoDocumento: TipoDocumento, versao = 1) {
    banco.inserir(Documento, {
      id: `doc-${tipoDocumento}-${versao}`,
      planoDeNegocioId: 'p-1',
      tipoDocumento,
      versao,
      nomeArquivo: 'a.pdf',
      mimeType: 'application/pdf',
      tamanhoBytes: '10',
      caminhoArmazenamento: 'p-1/a.pdf',
    })
  }
  const arquivo = (buffer: Buffer, originalname = 'plano.pdf') => ({
    originalname,
    size: buffer.length,
    buffer,
  })

  describe('criar', () => {
    it('cria o rascunho com o título da manifestação e registra o empreendedor', async () => {
      const criada = await service.criar({ manifestacaoId: 'man-1', cpfCnpj: CPF, telefone: ' 55 9999 ' }, dono)

      expect(criada).toMatchObject({
        titulo: 'Irrigação inteligente',
        status: S.RASCUNHO,
        editavel: true,
        manifestacaoId: 'man-1',
        resumoExecutivo: null,
        documentos: [],
        edital: { id: 'ed-1', numeroEdital: '001/2026' },
      })
      expect(banco.linhas(Empreendedor)).toEqual([
        expect.objectContaining({ usuarioId: dono.id, cpfCnpj: '52998224725', telefone: '55 9999' }),
      ])
    })

    it('reaproveita o registro de empreendedor e dispensa o CPF', async () => {
      empreendedorDoDono()
      await service.criar({ manifestacaoId: 'man-1' }, dono)
      expect(banco.linhas(Empreendedor)).toHaveLength(1)
      expect(banco.linhas(PlanoDeNegocio)[0]).toMatchObject({ empreendedorId: 'emp-1' })
    })

    it('exige CPF ou CNPJ válido na primeira proposta', async () => {
      await expect(service.criar({ manifestacaoId: 'man-1' }, dono)).rejects.toThrow(
        'Informe o CPF ou CNPJ',
      )
      await expect(
        service.criar({ manifestacaoId: 'man-1', cpfCnpj: '111.111.111-11' }, dono),
      ).rejects.toThrow(BadRequestException)
      expect(banco.linhas(PlanoDeNegocio)).toHaveLength(0)
    })

    it('recusa CPF já usado por outra conta', async () => {
      banco.inserir(Empreendedor, { id: 'emp-9', usuarioId: outro.id, cpfCnpj: '52998224725' })
      await expect(
        service.criar({ manifestacaoId: 'man-1', cpfCnpj: CPF }, dono),
      ).rejects.toThrow(ConflictException)
    })

    it('não aceita manifestação de outro usuário nem uma segunda proposta', async () => {
      await expect(
        service.criar({ manifestacaoId: 'man-1', cpfCnpj: CPF }, outro),
      ).rejects.toThrow(NotFoundException)

      proposta(S.RASCUNHO)
      await expect(service.criar({ manifestacaoId: 'man-1' }, dono)).rejects.toThrow(
        'já tem uma proposta',
      )
    })
  })

  describe('atualizar (rascunho)', () => {
    it('salva informações incompletas e permite limpar um campo', async () => {
      proposta(S.RASCUNHO)
      const salvo = await service.atualizar('p-1', { resumoExecutivo: '  Resumo  ' }, dono)
      expect(salvo).toMatchObject({ resumoExecutivo: 'Resumo', potencialPoluidor: null })

      const limpo = await service.atualizar('p-1', { resumoExecutivo: '', potencialPoluidor: PotencialPoluidor.BAIXO }, dono)
      expect(limpo).toMatchObject({ resumoExecutivo: null, potencialPoluidor: 'BAIXO' })
    })

    it('recupera o rascunho salvo', async () => {
      proposta(S.RASCUNHO)
      await service.atualizar('p-1', { titulo: 'Novo título', resumoExecutivo: 'Resumo' }, dono)
      expect(await service.buscar('p-1', dono)).toMatchObject({
        titulo: 'Novo título',
        resumoExecutivo: 'Resumo',
        status: S.RASCUNHO,
      })
      expect(await service.listarDoUsuario(dono.id)).toEqual([
        expect.objectContaining({ id: 'p-1', titulo: 'Novo título' }),
      ])
    })

    it('não aceita título em branco', async () => {
      proposta(S.RASCUNHO)
      await expect(service.atualizar('p-1', { titulo: '  ' }, dono)).rejects.toThrow(
        'Informe o nome da empresa ou do projeto.',
      )
    })

    it('guarda as respostas das perguntas, altera só as enviadas e apaga a que vem nula', async () => {
      proposta(S.RASCUNHO)
      await service.atualizar('p-1', { respostas: { canais: '  Venda direta  ', concorrentes: 'Nenhum' } }, dono)
      const salvo = await service.atualizar('p-1', { respostas: { concorrentes: null, custosFixos: 'Aluguel' } }, dono)

      expect(salvo.respostas).toEqual({ canais: 'Venda direta', custosFixos: 'Aluguel' })
      expect((await service.buscar('p-1', dono)).respostas).toEqual(salvo.respostas)
    })

    it('recusa pergunta desconhecida, valor que não é texto e texto acima do limite', async () => {
      proposta(S.RASCUNHO)
      for (const respostas of [
        { perguntaInventada: 'a' },
        { canais: 42 },
        { canais: 'a'.repeat(5001) },
        { estagioDeEvolucao: 'a'.repeat(101) },
      ]) {
        await expect(service.atualizar('p-1', { respostas }, dono)).rejects.toThrow(BadRequestException)
      }
      expect(banco.linhas(PlanoDeNegocio)[0].respostas).toEqual({})
    })

    it.each([S.SUBMETIDO, S.EM_TRIAGEM, S.EM_AVALIACAO, S.REPROVADO_TRIAGEM, S.DECISAO_REGISTRADA, S.RESULTADO_PUBLICADO])(
      'não altera proposta em %s',
      async (status) => {
        proposta(status, { resumoExecutivo: 'R', potencialPoluidor: 'BAIXO' })
        await expect(service.atualizar('p-1', { titulo: 'X' }, dono)).rejects.toThrow(ConflictException)
        expect(banco.linhas(PlanoDeNegocio)[0].titulo).toBe('Irrigação inteligente')
      },
    )

    it('em PENDENTE_CORRECAO permite editar, mas não deixar campo obrigatório em branco', async () => {
      proposta(S.PENDENTE_CORRECAO, COMPLETA)
      await expect(service.atualizar('p-1', { resumoExecutivo: null }, dono)).rejects.toThrow(BadRequestException)
      await expect(
        service.atualizar('p-1', { respostas: { propostaDeValor: null } }, dono),
      ).rejects.toThrow(BadRequestException)
      expect(banco.linhas(PlanoDeNegocio)[0].respostas).toEqual(RESPOSTAS)
      expect(await service.atualizar('p-1', { resumoExecutivo: 'Corrigido' }, dono)).toMatchObject({
        resumoExecutivo: 'Corrigido',
      })
    })

    it('proposta de outro usuário responde como inexistente', async () => {
      proposta(S.RASCUNHO)
      await expect(service.atualizar('p-1', { titulo: 'X' }, outro)).rejects.toThrow(NotFoundException)
      await expect(service.atualizar('p-1', { titulo: 'X' }, gestor)).rejects.toThrow(NotFoundException)
      await expect(service.buscar('p-1', outro)).rejects.toThrow(NotFoundException)
    })
  })

  describe('buscar', () => {
    it('gestor só vê a proposta depois do envio', async () => {
      const plano = proposta(S.RASCUNHO)
      await expect(service.buscar('p-1', gestor)).rejects.toThrow(NotFoundException)
      plano.status = S.SUBMETIDO
      expect(await service.buscar('p-1', gestor)).toMatchObject({ id: 'p-1', editavel: false })
    })
  })

  describe('listarParaGestao (painel)', () => {
    function enviada(n: number, status: StatusProposta) {
      return banco.inserir(PlanoDeNegocio, {
        id: `p-${n}`,
        titulo: `Proposta ${n}`,
        status,
        submetidoEm: new Date(2026, 10, n),
        atualizadoEm: new Date(2026, 10, n),
        edital: { id: 'ed-1', numeroEdital: '001/2026', titulo: 'Edital' },
        empreendedor: { usuario: { nome: `Pessoa ${n}` } },
      })
    }

    it('lista as enviadas com empreendedor, edital, etapa e status; rascunho fica de fora', async () => {
      enviada(1, S.SUBMETIDO)
      enviada(2, S.EM_AVALIACAO)
      enviada(3, S.RASCUNHO)
      enviada(4, S.RESULTADO_PUBLICADO)

      const pagina = await service.listarParaGestao(1, 20)

      expect(pagina).toMatchObject({ total: 3, pagina: 1, porPagina: 20 })
      expect(pagina.itens.map((item) => [item.titulo, item.empreendedor, item.etapa.rotulo, item.status])).toEqual([
        ['Proposta 4', 'Pessoa 4', 'Resultado', S.RESULTADO_PUBLICADO],
        ['Proposta 2', 'Pessoa 2', 'Avaliação', S.EM_AVALIACAO],
        ['Proposta 1', 'Pessoa 1', 'Triagem', S.SUBMETIDO],
      ])
      expect(pagina.itens[0].edital).toEqual({ id: 'ed-1', numeroEdital: '001/2026', titulo: 'Edital' })
      // Nada além do necessário para a tabela.
      expect(Object.keys(pagina.itens[0]).sort()).toEqual(
        ['atualizadoEm', 'edital', 'empreendedor', 'etapa', 'id', 'status', 'submetidoEm', 'titulo'],
      )
    })

    it('pagina o resultado e informa o total', async () => {
      for (let n = 1; n <= 5; n++) enviada(n, S.SUBMETIDO)

      const segunda = await service.listarParaGestao(2, 2)
      expect(segunda.total).toBe(5)
      expect(segunda.itens.map((item) => item.titulo)).toEqual(['Proposta 3', 'Proposta 2'])
      expect((await service.listarParaGestao(4, 2)).itens).toEqual([])
    })

    it('recusa página ou tamanho fora do intervalo', async () => {
      for (const [pagina, porPagina] of [[0, 20], [-1, 20], [1, 0], [1, 101], [1e20, 20], [1_000_001, 20], [1.5, 20], [NaN, 20]]) {
        await expect(service.listarParaGestao(pagina, porPagina)).rejects.toThrow(BadRequestException)
      }
    })
  })

  describe('avaliador', () => {
    const avaliador: AuthUser = { id: 'u-aval', email: 'a@x.com', name: 'A', role: TipoUsuario.AVALIADOR }
    const negado = new ForbiddenException('Você não tem designação válida para esta proposta.')

    it('com designação ativa consulta a proposta e baixa os documentos', async () => {
      proposta(S.EM_AVALIACAO, { resumoExecutivo: 'R', potencialPoluidor: 'BAIXO' })
      documento(TipoDocumento.PLANO_DE_NEGOCIO)
      acesso.exigirDesignacao.mockResolvedValue({ id: 'des-1' })

      const detalhe = await service.buscar('p-1', avaliador)
      expect(acesso.exigirDesignacao).toHaveBeenCalledWith('p-1', avaliador, banco.manager)
      expect(detalhe).toMatchObject({ id: 'p-1', resumoExecutivo: 'R' })
      expect(detalhe.documentos).toHaveLength(1)
      await expect(service.baixar('p-1', 'doc-PLANO_DE_NEGOCIO-1', avaliador)).resolves.toBeDefined()
    })

    it('sem designação recebe 403 na proposta e no documento, mesmo conhecendo os ids', async () => {
      proposta(S.EM_AVALIACAO)
      documento(TipoDocumento.PLANO_DE_NEGOCIO)
      acesso.exigirDesignacao.mockRejectedValue(negado)

      await expect(service.buscar('p-1', avaliador)).rejects.toThrow(ForbiddenException)
      await expect(service.baixar('p-1', 'doc-PLANO_DE_NEGOCIO-1', avaliador)).rejects.toThrow(ForbiddenException)
      expect(armazenamento.abrir).not.toHaveBeenCalled()
      // Proposta inexistente responde igual, sem revelar que não existe.
      await expect(service.buscar('p-9', avaliador)).rejects.toThrow(ForbiddenException)
    })

    it('designado continua sem poder alterar, anexar ou submeter', async () => {
      proposta(S.EM_AVALIACAO)
      acesso.exigirDesignacao.mockResolvedValue({ id: 'des-1' })
      await expect(service.atualizar('p-1', { titulo: 'X' }, avaliador)).rejects.toThrow(NotFoundException)
      await expect(service.anexar('p-1', TipoDocumento.OUTRO, arquivo(PDF), avaliador)).rejects.toThrow(NotFoundException)
      await expect(service.submeter('p-1', avaliador)).rejects.toThrow(NotFoundException)
    })

    it('dono e gestor não passam pela verificação de designação', async () => {
      proposta(S.EM_AVALIACAO)
      await service.buscar('p-1', dono)
      await service.buscar('p-1', gestor)
      expect(acesso.exigirDesignacao).not.toHaveBeenCalled()
    })
  })

  describe('anexar', () => {
    it('grava a primeira versão com formato, tamanho e hash do conteúdo', async () => {
      proposta(S.RASCUNHO)
      const anexado = await service.anexar('p-1', TipoDocumento.PLANO_DE_NEGOCIO, arquivo(PDF, 'C:\\pasta\\meu plano.exe'), dono)

      expect(anexado).toMatchObject({
        tipoDocumento: 'PLANO_DE_NEGOCIO',
        versao: 1,
        nomeArquivo: 'meu plano.pdf',
        mimeType: 'application/pdf',
        tamanhoBytes: PDF.length,
      })
      expect(armazenamento.salvar).toHaveBeenCalledWith('p-1', '.pdf', PDF)
      expect(banco.linhas(Documento)[0]).toMatchObject({
        enviadoPorId: dono.id,
        hashSha256: expect.stringMatching(/^[0-9a-f]{64}$/),
      })
    })

    it('um novo envio vira nova versão e passa a ser o documento atual', async () => {
      proposta(S.RASCUNHO)
      await service.anexar('p-1', TipoDocumento.PLANO_DE_NEGOCIO, arquivo(PDF), dono)
      const segundo = await service.anexar('p-1', TipoDocumento.PLANO_DE_NEGOCIO, arquivo(JPEG, 'foto.jpeg'), dono)

      expect(segundo).toMatchObject({ versao: 2, mimeType: 'image/jpeg', nomeArquivo: 'foto.jpg' })
      expect(banco.linhas(Documento)).toHaveLength(2)
      expect((await service.buscar('p-1', dono)).documentos).toEqual([
        expect.objectContaining({ versao: 2 }),
      ])
    })

    it('recusa envio sem arquivo ou em formato não aceito', async () => {
      proposta(S.RASCUNHO)
      await expect(service.anexar('p-1', TipoDocumento.OUTRO, undefined, dono)).rejects.toThrow('Selecione um arquivo.')
      await expect(
        service.anexar('p-1', TipoDocumento.OUTRO, arquivo(Buffer.from('MZ executável'), 'plano.pdf'), dono),
      ).rejects.toThrow('PDF, PNG ou JPEG')
      expect(armazenamento.salvar).not.toHaveBeenCalled()
    })

    it('não aceita anexo depois do envio', async () => {
      proposta(S.SUBMETIDO, { resumoExecutivo: 'R', potencialPoluidor: 'BAIXO' })
      await expect(
        service.anexar('p-1', TipoDocumento.OUTRO, arquivo(PDF), dono),
      ).rejects.toThrow(ConflictException)
      expect(armazenamento.salvar).not.toHaveBeenCalled()
    })

    it('recusa nova versão quando o documento atingiu o limite de envios', async () => {
      proposta(S.RASCUNHO)
      for (let i = 0; i < MAX_VERSOES_POR_DOCUMENTO; i++) {
        await service.anexar('p-1', TipoDocumento.PLANO_DE_NEGOCIO, arquivo(PDF), dono)
      }
      armazenamento.salvar.mockClear()

      await expect(
        service.anexar('p-1', TipoDocumento.PLANO_DE_NEGOCIO, arquivo(PDF), dono),
      ).rejects.toThrow(ConflictException)
      expect(armazenamento.salvar).not.toHaveBeenCalled()
      expect(banco.linhas(Documento)).toHaveLength(MAX_VERSOES_POR_DOCUMENTO)
      // Outro tipo de documento ainda pode ser enviado.
      await service.anexar('p-1', TipoDocumento.OUTRO, arquivo(PDF), dono)
    })

    it('no pedido de ajuste a contagem recomeça: o teto não impede de atender ao gestor', async () => {
      const plano = proposta(S.RASCUNHO)
      for (let i = 0; i < MAX_VERSOES_POR_DOCUMENTO; i++) {
        await service.anexar('p-1', TipoDocumento.DOCUMENTO_PESSOAL, arquivo(PDF), dono)
      }
      // A proposta foi enviada e o gestor pediu ajuste depois desses envios.
      for (const documento of banco.linhas(Documento)) documento.enviadoEm = new Date(1000)
      plano.status = S.PENDENTE_CORRECAO
      banco.inserir(HistoricoStatus, { planoDeNegocioId: 'p-1', statusNovo: S.PENDENTE_CORRECAO, alteradoEm: new Date(2000) })

      const corrigido = await service.anexar('p-1', TipoDocumento.DOCUMENTO_PESSOAL, arquivo(PDF), dono)
      expect(corrigido.versao).toBe(MAX_VERSOES_POR_DOCUMENTO + 1)

      // Dentro da rodada de ajuste o teto volta a valer.
      for (let i = 1; i < MAX_VERSOES_POR_DOCUMENTO; i++) {
        await service.anexar('p-1', TipoDocumento.DOCUMENTO_PESSOAL, arquivo(PDF), dono)
      }
      await expect(
        service.anexar('p-1', TipoDocumento.DOCUMENTO_PESSOAL, arquivo(PDF), dono),
      ).rejects.toThrow(/nesta etapa/)
    })

    it('recusa arquivo quando a proposta atingiu o total de envios', async () => {
      proposta(S.RASCUNHO)
      const tipos = [TipoDocumento.PLANO_DE_NEGOCIO, TipoDocumento.DOCUMENTO_PESSOAL, TipoDocumento.COMPROVANTE]
      for (let i = 0; i < MAX_ARQUIVOS_POR_PROPOSTA; i++) {
        await service.anexar('p-1', tipos[i % tipos.length], arquivo(PDF), dono)
      }
      armazenamento.salvar.mockClear()

      await expect(
        service.anexar('p-1', TipoDocumento.OUTRO, arquivo(PDF), dono),
      ).rejects.toThrow(/20 arquivos/)
      expect(armazenamento.salvar).not.toHaveBeenCalled()
    })

    it('tira do nome do arquivo os caracteres invisíveis e de direção', async () => {
      proposta(S.RASCUNHO)
      // "plano\u202Efdp.exe" aparece na tela como "planoexe.pdf".
      const nome = Buffer.from('pla\u200Bno\u202Efdp.exe', 'utf8').toString('latin1')
      const anexado = await service.anexar('p-1', TipoDocumento.OUTRO, arquivo(PDF, nome), dono)
      expect(anexado.nomeArquivo).toBe('planofdp.pdf')
    })

    it('apaga o arquivo do disco se o registro no banco falhar', async () => {
      proposta(S.RASCUNHO)
      banco.manager.save.mockRejectedValueOnce(new Error('falha no banco'))
      await expect(
        service.anexar('p-1', TipoDocumento.OUTRO, arquivo(PDF), dono),
      ).rejects.toThrow('falha no banco')
      expect(armazenamento.remover).toHaveBeenCalledWith('p-1/arquivo.pdf')
    })
  })

  describe('baixar', () => {
    it('entrega o documento da proposta e recusa o de outra proposta', async () => {
      proposta(S.RASCUNHO)
      documento(TipoDocumento.PLANO_DE_NEGOCIO)
      const { documento: descrito, conteudo } = await service.baixar('p-1', 'doc-PLANO_DE_NEGOCIO-1', dono)
      expect(descrito.nomeArquivo).toBe('a.pdf')
      expect(conteudo).toBe('conteudo')

      await expect(service.baixar('p-1', 'doc-inexistente', dono)).rejects.toThrow('Documento não encontrado.')
      await expect(service.baixar('p-1', 'doc-PLANO_DE_NEGOCIO-1', outro)).rejects.toThrow(NotFoundException)
    })
  })

  describe('submeter', () => {
    const completa = COMPLETA

    it('rejeita a submissão incompleta e lista o que falta', async () => {
      proposta(S.RASCUNHO)
      const erro: unknown = await service.submeter('p-1', dono).catch((e: unknown) => e)

      expect(erro).toBeInstanceOf(BadRequestException)
      const resposta = (erro as BadRequestException).getResponse() as { message: string[] }
      expect(resposta.message).toEqual([
        'Preencha o resumo executivo.',
        'Selecione o potencial poluidor.',
        'Preencha "Empreendedores" (Contato).',
        'Preencha "Proposta de valor" (O Negócio).',
        'Preencha "Segmento de clientes" (O Negócio).',
        'Preencha "Atividades-chave" (O Negócio).',
        'Preencha "Solução proposta" (Produto ou Serviço).',
        'Preencha "Estágio de evolução" (Produto ou Serviço).',
        'Preencha "Impacto ambiental do projeto" (Produto ou Serviço).',
        'Preencha "Formação dos sócios" (Gestão de Pessoas).',
        'Preencha "Fontes de receita" (Plano Financeiro).',
        'Preencha "Estrutura de custos" (Plano Financeiro).',
        'Anexe o documento: Plano de negócio.',
        'Anexe o documento: Documento pessoal.',
      ])
      expect(fluxo.transicionar).not.toHaveBeenCalled()
      expect(banco.linhas(PlanoDeNegocio)[0]).toMatchObject({ status: S.RASCUNHO, submetidoEm: null })
    })

    it('rejeita quando falta apenas uma resposta obrigatória', async () => {
      const { fontesDeReceita: _, ...semReceita } = RESPOSTAS
      proposta(S.RASCUNHO, { ...completa, respostas: semReceita })
      documento(TipoDocumento.PLANO_DE_NEGOCIO)
      documento(TipoDocumento.DOCUMENTO_PESSOAL)
      await expect(service.submeter('p-1', dono)).rejects.toThrow(BadRequestException)
      expect(fluxo.transicionar).not.toHaveBeenCalled()
    })

    it('rejeita quando falta apenas um documento obrigatório', async () => {
      proposta(S.RASCUNHO, completa)
      documento(TipoDocumento.PLANO_DE_NEGOCIO)
      documento(TipoDocumento.OUTRO)
      await expect(service.submeter('p-1', dono)).rejects.toThrow(BadRequestException)
      expect(fluxo.transicionar).not.toHaveBeenCalled()
    })

    it('envia o rascunho completo: SUBMETIDO pelo FluxoService, na mesma transação', async () => {
      proposta(S.RASCUNHO, completa)
      documento(TipoDocumento.PLANO_DE_NEGOCIO)
      documento(TipoDocumento.DOCUMENTO_PESSOAL)

      const enviada = await service.submeter('p-1', dono)

      expect(fluxo.transicionar).toHaveBeenCalledWith(
        { planoId: 'p-1', para: S.SUBMETIDO, usuario: dono },
        banco.manager,
      )
      expect(enviada).toMatchObject({ status: S.SUBMETIDO, editavel: false })
      expect(enviada.submetidoEm).toBeInstanceOf(Date)
    })

    it('reenvio após ajuste volta para EM_TRIAGEM e mantém a data da primeira submissão', async () => {
      const primeira = new Date('2026-11-01T12:00:00Z')
      proposta(S.PENDENTE_CORRECAO, { ...completa, submetidoEm: primeira })
      documento(TipoDocumento.PLANO_DE_NEGOCIO)
      documento(TipoDocumento.DOCUMENTO_PESSOAL)

      const enviada = await service.submeter('p-1', dono)

      expect(fluxo.transicionar).toHaveBeenCalledWith(
        expect.objectContaining({ para: S.EM_TRIAGEM }),
        banco.manager,
      )
      expect(enviada.submetidoEm).toEqual(primeira)
    })

    it('não reenvia proposta já submetida nem a de outro usuário', async () => {
      proposta(S.SUBMETIDO, completa)
      await expect(service.submeter('p-1', dono)).rejects.toThrow(ConflictException)
      await expect(service.submeter('p-1', outro)).rejects.toThrow(NotFoundException)
      expect(fluxo.transicionar).not.toHaveBeenCalled()
    })
  })
})
