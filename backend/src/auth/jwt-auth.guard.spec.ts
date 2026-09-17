import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './jwt-auth.guard';

function contextoComHeader(header: string | undefined): { context: ExecutionContext; request: any } {
  const request: any = { headers: header ? { authorization: header } : {} };
  const context = {
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
  return { context, request };
}

describe('JwtAuthGuard (#13)', () => {
  it('rejeita quando o header Authorization está ausente', () => {
    const authService = { verificarAccessToken: jest.fn() } as unknown as AuthService;
    const guard = new JwtAuthGuard(authService);
    const { context } = contextoComHeader(undefined);
    expect(() => guard.canActivate(context)).toThrow(UnauthorizedException);
    expect(authService.verificarAccessToken).not.toHaveBeenCalled();
  });

  it('rejeita quando o header não começa com "Bearer "', () => {
    const authService = { verificarAccessToken: jest.fn() } as unknown as AuthService;
    const guard = new JwtAuthGuard(authService);
    const { context } = contextoComHeader('Token abc123');
    expect(() => guard.canActivate(context)).toThrow(UnauthorizedException);
  });

  it('extrai o token do header, delega ao AuthService e anexa as claims em request.user', () => {
    const claims = { usuarioId: 'u1', organizacaoId: 'org1', papel: 'coordenacao_administracao' };
    const authService = { verificarAccessToken: jest.fn().mockReturnValue(claims) } as unknown as AuthService;
    const guard = new JwtAuthGuard(authService);
    const { context, request } = contextoComHeader('Bearer token-valido');

    expect(guard.canActivate(context)).toBe(true);
    expect(authService.verificarAccessToken).toHaveBeenCalledWith('token-valido');
    expect(request.user).toEqual(claims);
  });

  it('propaga a exceção do AuthService quando o token é inválido/expirado', () => {
    const authService = {
      verificarAccessToken: jest.fn().mockImplementation(() => {
        throw new UnauthorizedException('Token de acesso inválido ou expirado');
      }),
    } as unknown as AuthService;
    const guard = new JwtAuthGuard(authService);
    const { context } = contextoComHeader('Bearer token-invalido');
    expect(() => guard.canActivate(context)).toThrow(UnauthorizedException);
  });
});
