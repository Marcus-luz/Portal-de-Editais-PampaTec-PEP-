import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { AuthModule } from "../auth/auth.module";
import { Edital } from "../database/entities/edital.entity";
import { Manifestacao } from "../database/entities/manifestacao.entity";
import { ManifestacaoController } from "./manifestacao.controller";
import { EditaisController } from "./editais.controller";
import { ManifestacaoService } from "./manifestacao.service";

@Module({
  imports: [AuthModule, TypeOrmModule.forFeature([Manifestacao, Edital])],
  controllers: [ManifestacaoController, EditaisController],
  providers: [ManifestacaoService],
})
export class ManifestacaoModule {}
