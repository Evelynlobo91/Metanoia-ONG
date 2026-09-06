import { SetMetadata } from '@nestjs/common';

export const ROLES_KEY = 'papeisPermitidos';

/** Lista explícita de papéis autorizados para uma rota — ver RolesGuard (falha fechado se ausente). */
export const Roles = (...papeis: string[]) => SetMetadata(ROLES_KEY, papeis);
