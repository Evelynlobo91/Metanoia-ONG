import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { ConfiguracoesController } from './configuracoes.controller';
import { ConfiguracoesService } from './configuracoes.service';
import { MarcaPublicaController } from './marca-publica.controller';

@Module({
  imports: [AuthModule],
  controllers: [ConfiguracoesController, MarcaPublicaController],
  providers: [ConfiguracoesService],
})
export class ConfiguracoesModule {}
