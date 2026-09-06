import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { TenantClaims, TenantContextService } from '../database/tenant-context.service';
import { CriarVagaDto } from './dto/criar-vaga.dto';
import { OcuparVagaDto } from './dto/ocupar-vaga.dto';

@Injectable()
export class VagasService {
  constructor(private readonly tenantContext: TenantContextService) {}

  async criar(claims: TenantClaims, dto: CriarVagaDto) {
    await this.tenantContext.begin(claims);
    try {
      const { rows } = await this.tenantContext.query<{ id: string; identificador: string; status: string }>(
        `insert into vaga (organizacao_id, identificador) values ($1, $2) returning id, identificador, status`,
        [claims.organizacaoId, dto.identificador],
      );
      await this.tenantContext.commit();
      return rows[0];
    } catch (erro) {
      await this.tenantContext.rollback();
      throw erro;
    }
  }

  /**
   * Voluntária de plantão nunca recebe o campo `ocupante` — nem o codinome —
   * para casar com o critério de aceite de #10 ("vê apenas status da vaga").
   * A query em si decide o shape da resposta, não é um filtro posterior.
   */
  async listar(claims: TenantClaims) {
    await this.tenantContext.begin(claims);
    try {
      if (claims.papel === 'voluntaria_plantao') {
        const { rows } = await this.tenantContext.query(
          'select id, identificador, status from vaga order by identificador',
        );
        await this.tenantContext.commit();
        return rows;
      }

      const { rows } = await this.tenantContext.query(
        `select v.id, v.identificador, v.status,
                case when p.id is not null then json_build_object('id', p.id, 'codinome', p.codinome) else null end as ocupante
           from vaga v
           left join pessoa_atendida p on p.vaga_id = v.id
          order by v.identificador`,
      );
      await this.tenantContext.commit();
      return rows;
    } catch (erro) {
      await this.tenantContext.rollback();
      throw erro;
    }
  }

  async ocupar(claims: TenantClaims, vagaId: string, dto: OcuparVagaDto) {
    await this.tenantContext.begin(claims);
    try {
      const vaga = await this.tenantContext.query<{ id: string; status: string }>(
        'select id, status from vaga where id = $1',
        [vagaId],
      );
      if (vaga.rows.length === 0) {
        throw new NotFoundException('Vaga não encontrada');
      }
      if (vaga.rows[0].status === 'ocupada') {
        throw new ConflictException('Vaga já está ocupada');
      }

      const pessoa = await this.tenantContext.query<{ id: string; vaga_id: string | null }>(
        'select id, vaga_id from pessoa_atendida where id = $1',
        [dto.pessoaId],
      );
      if (pessoa.rows.length === 0) {
        throw new NotFoundException('Pessoa não encontrada');
      }
      if (pessoa.rows[0].vaga_id) {
        throw new ConflictException('Pessoa já ocupa outra vaga — libere-a primeiro');
      }

      await this.tenantContext.query("update vaga set status = 'ocupada' where id = $1", [vagaId]);
      await this.tenantContext.query('update pessoa_atendida set vaga_id = $2 where id = $1', [dto.pessoaId, vagaId]);

      await this.tenantContext.commit();
      return { id: vagaId, status: 'ocupada' };
    } catch (erro) {
      await this.tenantContext.rollback();
      throw erro;
    }
  }

  async liberar(claims: TenantClaims, vagaId: string) {
    await this.tenantContext.begin(claims);
    try {
      const vaga = await this.tenantContext.query<{ id: string }>('select id from vaga where id = $1', [vagaId]);
      if (vaga.rows.length === 0) {
        throw new NotFoundException('Vaga não encontrada');
      }

      await this.tenantContext.query('update pessoa_atendida set vaga_id = null where vaga_id = $1', [vagaId]);
      await this.tenantContext.query("update vaga set status = 'disponivel' where id = $1", [vagaId]);

      await this.tenantContext.commit();
      return { id: vagaId, status: 'disponivel' };
    } catch (erro) {
      await this.tenantContext.rollback();
      throw erro;
    }
  }
}
