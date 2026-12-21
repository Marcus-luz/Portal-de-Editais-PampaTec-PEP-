import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { aparar } from "../common/texto";
import { limiteDeManifestacoesPorEdital } from "../config/environment";
import { Edital } from "../database/entities/edital.entity";
import { Manifestacao } from "../database/entities/manifestacao.entity";
import { CriarManifestacaoDto } from "./dto/criar-manifestacao.dto";

/**
 * Edital que aceita inscrições agora: ativo e dentro do período. Datas em
 * branco não limitam (edital de fluxo contínuo não tem encerramento).
 */
export function editalAberto(edital: Edital, agora = new Date()): boolean {
  if (!edital.ativo) return false;
  if (edital.dataAbertura && edital.dataAbertura > agora) return false;
  if (edital.dataEncerramento && edital.dataEncerramento < agora) return false;
  return true;
}

@Injectable()
export class ManifestacaoService {
  constructor(
    @InjectRepository(Manifestacao)
    private readonly manifestacaoRepo: Repository<Manifestacao>,
    @InjectRepository(Edital)
    private readonly editalRepo: Repository<Edital>,
  ) {}

  /** Registra a manifestação em nome do usuário autenticado. */
  async criar(dto: CriarManifestacaoDto, usuarioId: string): Promise<Manifestacao> {
    const edital = await this.editalRepo.findOne({ where: { id: dto.editalId } });
    // Edital inativo não aparece na lista pública; responde como inexistente.
    if (!edital || !edital.ativo) {
      throw new NotFoundException(`Edital com id "${dto.editalId}" não encontrado.`);
    }
    if (!editalAberto(edital)) {
      throw new ConflictException("Este edital não está com as inscrições abertas.");
    }

    const dados = {
      nomeEmpreendedor: aparar(dto.nomeEmpreendedor),
      tituloProposta: aparar(dto.tituloProposta),
      baseTecnologica: aparar(dto.baseTecnologica),
      editalId: dto.editalId,
      usuarioId,
    };

    return this.manifestacaoRepo.manager.transaction(async (manager) => {
      // Uma inscrição por vez para o mesmo usuário: sem isto, um clique duplo
      // no envio passaria duas vezes pela verificação abaixo.
      await manager.query("SELECT pg_advisory_xact_lock(hashtext($1))", [usuarioId]);

      const repo = manager.getRepository(Manifestacao);
      const repetida = await repo.findOne({
        where: {
          usuarioId,
          editalId: dados.editalId,
          tituloProposta: dados.tituloProposta,
        },
      });
      // O mesmo usuário pode ter várias propostas no edital, mas não a mesma.
      if (repetida) {
        throw new ConflictException(
          "Você já registrou uma manifestação com este título neste edital.",
        );
      }
      const limite = limiteDeManifestacoesPorEdital();
      const doUsuario = await repo.count({ where: { usuarioId, editalId: dados.editalId } });
      if (limite > 0 && doUsuario >= limite) {
        throw new ConflictException(
          `Você já registrou ${limite} manifestações neste edital, que é o limite.`,
        );
      }
      return repo.save(repo.create(dados));
    });
  }

  /** Manifestações do usuário, da mais recente para a mais antiga. */
  async listarDoUsuario(usuarioId: string): Promise<Manifestacao[]> {
    return this.manifestacaoRepo.find({
      where: { usuarioId },
      relations: { edital: true },
      order: { criadoEm: "DESC" },
    });
  }

  /** Editais com inscrições abertas. */
  async listarEditais(): Promise<Edital[]> {
    const ativos = await this.editalRepo.find({
      where: { ativo: true },
      order: { ano: "DESC", titulo: "ASC" },
    });
    return ativos.filter((edital) => editalAberto(edital));
  }
}
