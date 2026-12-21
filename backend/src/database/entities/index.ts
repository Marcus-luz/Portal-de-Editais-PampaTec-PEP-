import { Avaliacao } from "./avaliacao.entity";
import { RubricaConfigurada } from "./rubrica-configurada.entity";
import { Avaliador } from "./avaliador.entity";
import { Banca } from "./banca.entity";
import { Decisao } from "./decisao.entity";
import { DesignacaoAvaliador } from "./designacao-avaliador.entity";
import { Documento } from "./documento.entity";
import { Edital } from "./edital.entity";
import { Empreendedor } from "./empreendedor.entity";
import { HistoricoStatus } from "./historico-status.entity";
import { Manifestacao } from "./manifestacao.entity";
import { Mentoria } from "./mentoria.entity";
import { Pendencia } from "./pendencia.entity";
import { PlanoDeNegocio } from "./plano-de-negocio.entity";
import { ProjetoPed } from "./projeto-ped.entity";
import { Triagem } from "./triagem.entity";
import { Usuario } from "./usuario.entity";

export {
  Avaliacao,
  RubricaConfigurada,
  Avaliador,
  Banca,
  Decisao,
  DesignacaoAvaliador,
  Documento,
  Edital,
  Empreendedor,
  HistoricoStatus,
  Manifestacao,
  Mentoria,
  Pendencia,
  PlanoDeNegocio,
  ProjetoPed,
  Triagem,
  Usuario,
};

export const entities = [
  Usuario,
  Empreendedor,
  Avaliador,
  Edital,
  Manifestacao,
  PlanoDeNegocio,
  Documento,
  HistoricoStatus,
  Triagem,
  Pendencia,
  Mentoria,
  DesignacaoAvaliador,
  Avaliacao,
  RubricaConfigurada,
  Decisao,
  Banca,
  ProjetoPed,
];
