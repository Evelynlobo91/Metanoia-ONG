import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AtendimentosController } from './atendimentos.controller';
import { AtendimentosService } from './atendimentos.service';

@Module({
  imports: [AuthModule],
  controllers: [AtendimentosController],
  providers: [AtendimentosService],
})
export class AgendaModule {}
