import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { DespesasController } from './despesas.controller';
import { DespesasService } from './despesas.service';
import { DoacoesController } from './doacoes.controller';
import { DoacoesService } from './doacoes.service';
import { RelatorioController } from './relatorio.controller';
import { RelatorioService } from './relatorio.service';

@Module({
  imports: [AuthModule],
  controllers: [DoacoesController, DespesasController, RelatorioController],
  providers: [DoacoesService, DespesasService, RelatorioService],
})
export class FinanceiroModule {}
