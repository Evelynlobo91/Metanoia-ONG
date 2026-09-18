import { Body, Controller, Get, Param, Post, Put, Req, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { CriarOrganizacaoDto } from './dto/criar-organizacao.dto';
import { UpsertTermosDto } from './dto/upsert-termos.dto';
import { VerificarEmailDto } from './dto/verificar-email.dto';
import { OnboardingService } from './onboarding.service';

// Mesmo raciocínio de LOGIN_THROTTLE_LIMIT em AuthController: configurável
// para não colidir com os demais testes automatizados, restritivo por
// padrão em produção (mitiga abuso do endpoint público de cadastro).
const ONBOARDING_THROTTLE_LIMIT = Number(process.env.ONBOARDING_THROTTLE_LIMIT ?? 5);

@Controller()
export class OnboardingController {
  constructor(private readonly onboardingService: OnboardingService) {}

  // --- Rotas públicas (sem autenticação) ---------------------------------

  @Get('tipos-organizacao')
  async listarTipos() {
    return this.onboardingService.listarTiposOrganizacao();
  }

  @Get('tipos-organizacao/:id/termos-padrao')
  async termosPadrao(@Param('id') id: string) {
    return this.onboardingService.listarTermosPadrao(id);
  }

  @Throttle({ default: { limit: ONBOARDING_THROTTLE_LIMIT, ttl: 60_000 } })
  @Post('organizacoes')
  async criar(@Body() dto: CriarOrganizacaoDto) {
    return this.onboardingService.criarOrganizacao(dto);
  }

  @Post('organizacoes/verificar-email')
  async verificarEmail(@Body() dto: VerificarEmailDto) {
    return this.onboardingService.verificarEmail(dto);
  }

  // --- Rotas autenticadas ---

  // Qualquer perfil da própria organização — a terminologia aparece na
  // interface de todo mundo, não só de quem tem permissão para editá-la.
  @Get('organizacoes/:id/termos')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('coordenacao_administracao', 'equipe_tecnica', 'voluntaria_plantao', 'financeiro_doacoes')
  async obterTermos(@Req() request: any, @Param('id') id: string) {
    return this.onboardingService.obterTermosEfetivos(request.user, id);
  }

  // --- Rotas autenticadas (só Coordenação/Administração da própria organização) ---

  @Put('organizacoes/:id/termos')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('coordenacao_administracao')
  async upsertTermos(@Req() request: any, @Param('id') id: string, @Body() dto: UpsertTermosDto) {
    return this.onboardingService.upsertTermos(request.user, id, dto.termos);
  }

  @Post('organizacoes/:id/concluir-onboarding')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('coordenacao_administracao')
  async concluir(@Req() request: any, @Param('id') id: string) {
    return this.onboardingService.concluirOnboarding(request.user, id);
  }
}
