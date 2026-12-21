import { ConflictException, NotFoundException } from "@nestjs/common";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Test, TestingModule } from "@nestjs/testing";
import { getRepositoryToken } from "@nestjs/typeorm";
import { Edital } from "../database/entities/edital.entity";
import { Manifestacao } from "../database/entities/manifestacao.entity";
import { StatusManifestacao, TipoEdital } from "../database/enums";
import { CriarManifestacaoDto } from "./dto/criar-manifestacao.dto";
import { ManifestacaoService } from "./manifestacao.service";

const editalMock: Edital = {
  id: "00000000-0000-0000-0000-000000000001",
  numeroEdital: "001/2024",
  ano: 2024,
  titulo: "Edital de Incubação 2024",
  tipoEdital: TipoEdital.INCUBACAO,
  descricao: null,
  dataAbertura: null,
  dataEncerramento: null,
  ativo: true,
  criadoEm: new Date(),
};

const manifestacaoMock: Manifestacao = {
  id: "00000000-0000-0000-0000-000000000002",
  nomeEmpreendedor: "João Silva",
  tituloProposta: "App de Gestão Agrícola",
  baseTecnologica: "Inteligência Artificial e IoT",
  editalId: editalMock.id,
  usuarioId: "00000000-0000-0000-0000-000000000003",
  status: StatusManifestacao.MANIFESTACAO_REGISTRADA,
  criadoEm: new Date(),
};

describe("ManifestacaoService", () => {
  let service: ManifestacaoService;

  // A criação roda em transação; o manager devolve o mesmo repositório.
  const managerMock = {
    query: vi.fn(),
    getRepository: () => manifestacaoRepoMock,
  };
  const manifestacaoRepoMock = {
    create: vi.fn(),
    save: vi.fn<(...args: any[]) => Promise<Manifestacao>>(),
    find: vi.fn<(...args: any[]) => Promise<Manifestacao[]>>(),
    findOne: vi.fn<(...args: any[]) => Promise<Manifestacao | null>>(),
    count: vi.fn<(...args: any[]) => Promise<number>>(async () => 0),
    manager: {
      transaction: (executar: (manager: typeof managerMock) => unknown) => executar(managerMock),
    },
  };

  const editalRepoMock = {
    findOne: vi.fn<(...args: any[]) => Promise<Edital | null>>(),
    find: vi.fn<(...args: any[]) => Promise<Edital[]>>(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ManifestacaoService,
        { provide: getRepositoryToken(Manifestacao), useValue: manifestacaoRepoMock },
        { provide: getRepositoryToken(Edital), useValue: editalRepoMock },
      ],
    }).compile();

    service = module.get<ManifestacaoService>(ManifestacaoService);
    vi.clearAllMocks();
  });

  describe("criar", () => {
    const usuarioId = "00000000-0000-0000-0000-000000000003";
    const dto: CriarManifestacaoDto = {
      nomeEmpreendedor: "João Silva",
      tituloProposta: "App de Gestão Agrícola",
      baseTecnologica: "Inteligência Artificial e IoT",
      editalId: editalMock.id,
    };

    it("deve criar e retornar a manifestação quando o edital existe", async () => {
      editalRepoMock.findOne.mockResolvedValue(editalMock);
      manifestacaoRepoMock.findOne.mockResolvedValue(null);
      manifestacaoRepoMock.create.mockReturnValue(manifestacaoMock);
      manifestacaoRepoMock.save.mockResolvedValue(manifestacaoMock);

      const resultado = await service.criar(dto, usuarioId);

      expect(editalRepoMock.findOne).toHaveBeenCalledWith({
        where: { id: dto.editalId },
      });
      expect(manifestacaoRepoMock.create).toHaveBeenCalledWith({
        nomeEmpreendedor: dto.nomeEmpreendedor,
        tituloProposta: dto.tituloProposta,
        baseTecnologica: dto.baseTecnologica,
        editalId: dto.editalId,
        usuarioId,
      });
      expect(manifestacaoRepoMock.save).toHaveBeenCalledWith(manifestacaoMock);
      expect(resultado).toEqual(manifestacaoMock);
      expect(resultado.status).toBe(StatusManifestacao.MANIFESTACAO_REGISTRADA);
    });

    it("recusa quando o usuário já atingiu o limite de manifestações no edital", async () => {
      editalRepoMock.findOne.mockResolvedValue(editalMock);
      manifestacaoRepoMock.findOne.mockResolvedValue(null);
      manifestacaoRepoMock.count.mockResolvedValueOnce(10);

      await expect(service.criar(dto, usuarioId)).rejects.toThrow(/10 manifestações.*limite/);
      expect(manifestacaoRepoMock.count).toHaveBeenCalledWith({
        where: { usuarioId, editalId: dto.editalId },
      });
      expect(manifestacaoRepoMock.save).not.toHaveBeenCalled();
    });

    it("o limite de manifestações é configurável, e zero o desliga", async () => {
      editalRepoMock.findOne.mockResolvedValue(editalMock);
      manifestacaoRepoMock.findOne.mockResolvedValue(null);
      manifestacaoRepoMock.create.mockReturnValue(manifestacaoMock);
      manifestacaoRepoMock.save.mockResolvedValue(manifestacaoMock);

      vi.stubEnv("LIMITE_MANIFESTACOES_POR_EDITAL", "2");
      manifestacaoRepoMock.count.mockResolvedValueOnce(2);
      await expect(service.criar(dto, usuarioId)).rejects.toThrow(/2 manifestações/);

      vi.stubEnv("LIMITE_MANIFESTACOES_POR_EDITAL", "0");
      manifestacaoRepoMock.count.mockResolvedValueOnce(500);
      await expect(service.criar(dto, usuarioId)).resolves.toEqual(manifestacaoMock);
      vi.unstubAllEnvs();
    });

    it("deve lançar NotFoundException quando o edital não for encontrado", async () => {
      editalRepoMock.findOne.mockResolvedValue(null);

      await expect(service.criar(dto, usuarioId)).rejects.toThrow(NotFoundException);
      expect(manifestacaoRepoMock.create).not.toHaveBeenCalled();
      expect(manifestacaoRepoMock.save).not.toHaveBeenCalled();
    });

    it("trata edital inativo como inexistente", async () => {
      editalRepoMock.findOne.mockResolvedValue({ ...editalMock, ativo: false });

      await expect(service.criar(dto, usuarioId)).rejects.toThrow(NotFoundException);
      expect(manifestacaoRepoMock.save).not.toHaveBeenCalled();
    });

    it("recusa edital encerrado ou que ainda não abriu", async () => {
      const ontem = new Date(Date.now() - 24 * 60 * 60 * 1000);
      const amanha = new Date(Date.now() + 24 * 60 * 60 * 1000);

      editalRepoMock.findOne.mockResolvedValue({ ...editalMock, dataEncerramento: ontem });
      await expect(service.criar(dto, usuarioId)).rejects.toThrow(ConflictException);

      editalRepoMock.findOne.mockResolvedValue({ ...editalMock, dataAbertura: amanha });
      await expect(service.criar(dto, usuarioId)).rejects.toThrow(ConflictException);
      expect(manifestacaoRepoMock.save).not.toHaveBeenCalled();
    });

    it("aceita edital dentro do período", async () => {
      const ontem = new Date(Date.now() - 24 * 60 * 60 * 1000);
      const amanha = new Date(Date.now() + 24 * 60 * 60 * 1000);
      editalRepoMock.findOne.mockResolvedValue({ ...editalMock, dataAbertura: ontem, dataEncerramento: amanha });
      manifestacaoRepoMock.findOne.mockResolvedValue(null);
      manifestacaoRepoMock.save.mockResolvedValue(manifestacaoMock);

      await expect(service.criar(dto, usuarioId)).resolves.toEqual(manifestacaoMock);
    });

    it("grava os textos sem espaços nas pontas", async () => {
      editalRepoMock.findOne.mockResolvedValue(editalMock);
      manifestacaoRepoMock.findOne.mockResolvedValue(null);
      manifestacaoRepoMock.save.mockResolvedValue(manifestacaoMock);

      await service.criar({ ...dto, tituloProposta: "  App  ", nomeEmpreendedor: " João " }, usuarioId);

      expect(manifestacaoRepoMock.create).toHaveBeenCalledWith(
        expect.objectContaining({ tituloProposta: "App", nomeEmpreendedor: "João" }),
      );
    });

    it("recusa a mesma manifestação repetida, sob bloqueio por usuário", async () => {
      editalRepoMock.findOne.mockResolvedValue(editalMock);
      manifestacaoRepoMock.findOne.mockResolvedValue(manifestacaoMock);

      await expect(service.criar(dto, usuarioId)).rejects.toThrow(ConflictException);

      expect(managerMock.query).toHaveBeenCalledWith(expect.stringContaining("pg_advisory_xact_lock"), [usuarioId]);
      expect(manifestacaoRepoMock.findOne).toHaveBeenCalledWith({
        where: { usuarioId, editalId: dto.editalId, tituloProposta: dto.tituloProposta },
      });
      expect(manifestacaoRepoMock.save).not.toHaveBeenCalled();
    });
  });

  describe("listarDoUsuario", () => {
    it("deve retornar só as manifestações do usuário, com o edital", async () => {
      manifestacaoRepoMock.find.mockResolvedValue([manifestacaoMock]);

      const resultado = await service.listarDoUsuario("usuario-1");

      expect(manifestacaoRepoMock.find).toHaveBeenCalledWith({
        where: { usuarioId: "usuario-1" },
        relations: { edital: true },
        order: { criadoEm: "DESC" },
      });
      expect(resultado).toEqual([manifestacaoMock]);
    });
  });

  describe("listarEditais", () => {
    it("não lista edital encerrado nem o que ainda não abriu", async () => {
      const ontem = new Date(Date.now() - 24 * 60 * 60 * 1000);
      const amanha = new Date(Date.now() + 24 * 60 * 60 * 1000);
      editalRepoMock.find.mockResolvedValue([
        editalMock,
        { ...editalMock, id: "encerrado", dataEncerramento: ontem },
        { ...editalMock, id: "futuro", dataAbertura: amanha },
        { ...editalMock, id: "vigente", dataAbertura: ontem, dataEncerramento: amanha },
      ]);

      const resultado = await service.listarEditais();

      expect(resultado.map((edital) => edital.id)).toEqual([editalMock.id, "vigente"]);
    });

    it("deve retornar lista de editais ativos", async () => {
      editalRepoMock.find.mockResolvedValue([editalMock]);

      const resultado = await service.listarEditais();

      expect(editalRepoMock.find).toHaveBeenCalledWith({
        where: { ativo: true },
        order: { ano: "DESC", titulo: "ASC" },
      });
      expect(resultado).toEqual([editalMock]);
    });
  });
});
