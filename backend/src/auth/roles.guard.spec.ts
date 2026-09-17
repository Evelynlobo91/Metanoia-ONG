import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RolesGuard } from './roles.guard';

function contextoComUsuario(papel: string | undefined): ExecutionContext {
  return {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({
      getRequest: () => ({ user: papel ? { papel } : undefined }),
    }),
  } as unknown as ExecutionContext;
}

describe('RolesGuard (#13) — defesa em profundidade acima do RLS', () => {
  it('permite quando o papel da requisição está na lista de @Roles', () => {
    const reflector = { getAllAndOverride: () => ['coordenacao_administracao'] } as unknown as Reflector;
    const guard = new RolesGuard(reflector);
    expect(guard.canActivate(contextoComUsuario('coordenacao_administracao'))).toBe(true);
  });

  it('nega quando o papel da requisição não está na lista de @Roles', () => {
    const reflector = { getAllAndOverride: () => ['coordenacao_administracao'] } as unknown as Reflector;
    const guard = new RolesGuard(reflector);
    expect(() => guard.canActivate(contextoComUsuario('voluntaria_plantao'))).toThrow(ForbiddenException);
  });

  it('nega quando não há usuário autenticado no request', () => {
    const reflector = { getAllAndOverride: () => ['coordenacao_administracao'] } as unknown as Reflector;
    const guard = new RolesGuard(reflector);
    expect(() => guard.canActivate(contextoComUsuario(undefined))).toThrow(ForbiddenException);
  });

  it('falha fechado (nega) quando a rota não declara @Roles — erro de configuração nunca vira acesso liberado', () => {
    const reflector = { getAllAndOverride: () => undefined } as unknown as Reflector;
    const guard = new RolesGuard(reflector);
    expect(() => guard.canActivate(contextoComUsuario('coordenacao_administracao'))).toThrow(ForbiddenException);
  });

  it('falha fechado quando @Roles está declarado como lista vazia', () => {
    const reflector = { getAllAndOverride: () => [] } as unknown as Reflector;
    const guard = new RolesGuard(reflector);
    expect(() => guard.canActivate(contextoComUsuario('coordenacao_administracao'))).toThrow(ForbiddenException);
  });
});
