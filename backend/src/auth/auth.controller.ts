import { Body, Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { TenantContextService } from '../database/tenant-context.service';
import { AuthService } from './auth.service';
import { ConfirmarMfaDto } from './dto/confirmar-mfa.dto';
import { IniciarMfaDto } from './dto/iniciar-mfa.dto';
import { LoginDto } from './dto/login.dto';
import { RefreshDto } from './dto/refresh.dto';
import { JwtAuthGuard } from './jwt-auth.guard';

// Configurável por ambiente para não colidir, nos testes automatizados, com o
// bloqueio de conta (mecanismo separado, por usuário, ver AuthService) quando
// vários casos de teste disparam do mesmo IP na mesma janela de 60s. Em
// produção, manter o padrão restritivo de 5/min.
const LOGIN_THROTTLE_LIMIT = Number(process.env.LOGIN_THROTTLE_LIMIT ?? 5);

@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly tenantContext: TenantContextService,
  ) {}

  // Rate limit dedicado e mais restritivo que o padrão global — ver #7
  // (mitigar força bruta), além do bloqueio de conta persistido no banco.
  @Throttle({ default: { limit: LOGIN_THROTTLE_LIMIT, ttl: 60_000 } })
  @Post('login')
  async login(@Body() dto: LoginDto) {
    return this.authService.login(dto.email, dto.senha, dto.codigoMfa, this.tenantContext, dto.organizacaoSlug);
  }

  // Reautentica com e-mail/senha (nenhum token de sessão existe ainda para
  // um perfil administrativo sem MFA — ver AuthService.iniciarConfiguracaoMfa).
  @Throttle({ default: { limit: LOGIN_THROTTLE_LIMIT, ttl: 60_000 } })
  @Post('mfa/iniciar-configuracao')
  async iniciarConfiguracaoMfa(@Body() dto: IniciarMfaDto) {
    return this.authService.iniciarConfiguracaoMfa(dto.email, dto.senha);
  }

  @Throttle({ default: { limit: LOGIN_THROTTLE_LIMIT, ttl: 60_000 } })
  @Post('mfa/confirmar-configuracao')
  async confirmarConfiguracaoMfa(@Body() dto: ConfirmarMfaDto) {
    return this.authService.confirmarConfiguracaoMfa(dto.email, dto.senha, dto.codigo);
  }

  @Post('refresh')
  async refresh(@Body() dto: RefreshDto) {
    return this.authService.refresh(dto.refreshToken, this.tenantContext);
  }

  @Post('logout')
  async logout(@Body() dto: RefreshDto) {
    await this.authService.logout(dto.refreshToken, this.tenantContext);
    return { ok: true };
  }

  // Endpoint de verificação: prova que o RLS de #6 se aplica de ponta a
  // ponta através da API, sem nenhuma lógica extra de filtro aqui — quem
  // decide o que a query abaixo retorna é a política de RLS em `usuario`.
  @UseGuards(JwtAuthGuard)
  @Get('me')
  async me(@Req() request: any) {
    await this.tenantContext.begin(request.user);
    try {
      const { rows } = await this.tenantContext.query(
        'select id, email, nome, papel, organizacao_id from usuario order by criado_em',
      );
      await this.tenantContext.commit();
      return rows;
    } catch (erro) {
      await this.tenantContext.rollback();
      throw erro;
    }
  }
}
