import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ROLES_KEY } from './roles.decorator';

/**
 * Defesa em profundidade acima do RLS (#6): nega no nível da rota, antes de
 * qualquer query, em vez de depender só do banco devolver 0 linhas. Ver #8.
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const papeisPermitidos = this.reflector.getAllAndOverride<string[] | undefined>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    // Rota sem @Roles() declarado explicitamente é tratada como erro de
    // configuração, não como "aberta para qualquer perfil" — falhar fechado.
    if (!papeisPermitidos || papeisPermitidos.length === 0) {
      throw new ForbiddenException('Rota sem política de papéis definida');
    }

    const request = context.switchToHttp().getRequest();
    const papel: string | undefined = request.user?.papel;

    if (!papel || !papeisPermitidos.includes(papel)) {
      throw new ForbiddenException('Perfil sem permissão para este recurso');
    }
    return true;
  }
}
