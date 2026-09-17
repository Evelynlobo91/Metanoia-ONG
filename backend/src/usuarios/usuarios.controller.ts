import { Body, Controller, Get, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { AtualizarUsuarioDto } from './dto/atualizar-usuario.dto';
import { CriarUsuarioDto } from './dto/criar-usuario.dto';
import { UsuariosService } from './usuarios.service';

// Gestão de voluntárias/equipe (#11) é exclusiva de Coordenação/Administração
// em todas as rotas — mesmo escopo de quem pode ler/escrever `usuario` fora
// da própria conta (ver usuario_leitura/usuario_escrita/usuario_update, 0002).
@Controller('usuarios')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('coordenacao_administracao')
export class UsuariosController {
  constructor(private readonly usuariosService: UsuariosService) {}

  @Get()
  async listar(@Req() request: any) {
    return this.usuariosService.listar(request.user);
  }

  @Post()
  async criar(@Req() request: any, @Body() dto: CriarUsuarioDto) {
    return this.usuariosService.criar(request.user, dto);
  }

  @Patch(':id')
  async atualizar(@Req() request: any, @Param('id') id: string, @Body() dto: AtualizarUsuarioDto) {
    return this.usuariosService.atualizar(request.user, id, dto);
  }

  @Post(':id/desativar')
  async desativar(@Req() request: any, @Param('id') id: string) {
    return this.usuariosService.desativar(request.user, id);
  }
}
