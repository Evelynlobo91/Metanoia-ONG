import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AgendaModule } from './agenda/agenda.module';
import { AuditoriaModule } from './auditoria/auditoria.module';
import { AuthModule } from './auth/auth.module';
import { ConfiguracoesModule } from './configuracoes/configuracoes.module';
import { DatabaseModule } from './database/database.module';
import { EmailModule } from './email/email.module';
import { FinanceiroModule } from './financeiro/financeiro.module';
import { OnboardingModule } from './onboarding/onboarding.module';
import { PessoasModule } from './pessoas/pessoas.module';
import { UsuariosModule } from './usuarios/usuarios.module';
import { VagasModule } from './vagas/vagas.module';

@Module({
  imports: [
    // Limite global (mais permissivo); o login tem seu próprio @Throttle
    // mais restrito — ver AuthController.
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 100 }]),
    EmailModule,
    DatabaseModule,
    AuthModule,
    PessoasModule,
    VagasModule,
    OnboardingModule,
    UsuariosModule,
    ConfiguracoesModule,
    FinanceiroModule,
    AgendaModule,
    AuditoriaModule,
  ],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
