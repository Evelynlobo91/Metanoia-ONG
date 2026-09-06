import { Injectable, NotFoundException } from '@nestjs/common';
import { TenantClaims, TenantContextService } from '../database/tenant-context.service';

@Injectable()
export class PessoasService {
  constructor(private readonly tenantContext: TenantContextService) {}

  /**
   * Nunca seleciona nenhuma coluna de `pessoa_atendida_identificacao` — a
   * voluntária de plantão não recebe esses campos porque a query em si não
   * os busca, não só porque o RLS (#6) os filtraria depois. Duas camadas
   * independentes, não uma dependendo da outra.
   */
  async listar(claims: TenantClaims) {
    await this.tenantContext.begin(claims);
    try {
      const { rows } = await this.tenantContext.query(
        'select id, codinome, status from pessoa_atendida order by criado_em',
      );
      await this.tenantContext.commit();
      return rows;
    } catch (erro) {
      await this.tenantContext.rollback();
      throw erro;
    }
  }

  /**
   * Retorna só a presença/ausência dos campos, nunca o valor decifrado —
   * decifrar com pgcrypto e gerir a chave é escopo da issue #26, não desta.
   */
  async identificacao(claims: TenantClaims, pessoaId: string) {
    await this.tenantContext.begin(claims);
    try {
      const { rows } = await this.tenantContext.query<{ tem_nome: boolean; tem_cpf: boolean }>(
        `select nome_real_cifrado is not null as tem_nome, cpf_cifrado is not null as tem_cpf
           from pessoa_atendida_identificacao
          where pessoa_atendida_id = $1`,
        [pessoaId],
      );
      await this.tenantContext.commit();
      if (rows.length === 0) {
        throw new NotFoundException('Identificação não encontrada');
      }
      return rows[0];
    } catch (erro) {
      await this.tenantContext.rollback();
      throw erro;
    }
  }
}
