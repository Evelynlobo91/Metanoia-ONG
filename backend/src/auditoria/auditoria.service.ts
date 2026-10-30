import { Injectable } from '@nestjs/common';
import { TenantClaims, TenantContextService } from '../database/tenant-context.service';
import { FiltroAuditoriaDto } from './dto/filtro-auditoria.dto';

const LIMITE_PADRAO = 100;

@Injectable()
export class AuditoriaService {
  constructor(private readonly tenantContext: TenantContextService) {}

  /**
   * Só coordenação chega aqui (RolesGuard), e a RLS de `auditoria` (0014)
   * repete a regra no banco. A consulta em si não é auditada: auditar quem
   * leu a auditoria geraria uma entrada nova a cada página aberta, e o acesso
   * já é restrito ao perfil que responde pela organização.
   */
  async consultar(claims: TenantClaims, filtro: FiltroAuditoriaDto) {
    await this.tenantContext.begin(claims);
    try {
      const { rows } = await this.tenantContext.query(
        `select a.id, a.criado_em, a.acao, a.recurso, a.recurso_id, a.campos, a.detalhes,
                a.usuario_id, a.papel, u.nome as usuario_nome
           from auditoria a
           left join usuario u on u.id = a.usuario_id
          where ($1::text is null or a.recurso = $1)
            and ($2::uuid is null or a.recurso_id = $2)
            and ($3::uuid is null or a.usuario_id = $3)
            and ($4::text is null or a.acao = $4)
            and a.criado_em >= coalesce($5::timestamptz, '-infinity')
            and a.criado_em <= coalesce($6::timestamptz, 'infinity')
            and ($7::bigint is null or a.id < $7)
          order by a.id desc
          limit $8`,
        [
          filtro.recurso ?? null,
          filtro.recursoId ?? null,
          filtro.usuarioId ?? null,
          filtro.acao ?? null,
          filtro.inicio ?? null,
          filtro.fim ?? null,
          filtro.antesDe ?? null,
          filtro.limite ?? LIMITE_PADRAO,
        ],
      );
      await this.tenantContext.commit();
      return rows;
    } catch (erro) {
      await this.tenantContext.rollback();
      throw erro;
    }
  }
}
