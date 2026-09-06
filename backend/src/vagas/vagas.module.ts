import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { VagasController } from './vagas.controller';
import { VagasService } from './vagas.service';

@Module({
  imports: [AuthModule],
  controllers: [VagasController],
  providers: [VagasService],
})
export class VagasModule {}
