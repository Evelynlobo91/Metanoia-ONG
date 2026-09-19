import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { TenantClaims, TenantContextService } from '../database/tenant-context.service';
import { AtualizarDespesaDto } from './dto/atualizar-despesa.dto';
import { CriarDespesaDto } from './dto/criar-despesa.dto';
import { FiltroPeriodoDto } from './dto/filtro-periodo.dto';

// data_despesa::text — mesmo motivo de doacoes.service.ts: sem o cast, o
// driver devolve `date` como objeto Date do JS (vira timestamp ISO completo
// ao serializar), não "AAAA-MM-DD".
const COLUNAS = "id, categoria, descricao, valor, data_despesa::text as data_despesa, observacoes, criado_em";

@Injectable()
export class DespesasService {
  constructor(private readonly tenantContext: TenantContextService) {}

  async listar(claims: TenantClaims, filtro: FiltroPeriodoDto) {
    await this.tenantContext.begin(claims);
    try {
      const { rows } = await this.tenantContext.query(
        `select ${COLUNAS} from despesa
          where data_despesa >= coalesce($1, '-infinity'::date)
            and data_despesa <= coalesce($2, 'infinity'::date)
          order by data_despesa desc, criado_em desc`,
        [filtro.inicio ?? null, filtro.fim ?? null],
      );
      await this.tenantContext.commit();
      return rows;
    } catch (erro) {
      await this.tenantContext.rollback();
      throw erro;
    }
  }

  async criar(claims: TenantClaims, dto: CriarDespesaDto) {
    await this.tenantContext.begin(claims);
    try {
      const org = await this.tenantContext.query<{ status: string }>('select status from organizacao where id = $1', [
        claims.organizacaoId,
      ]);
      if (org.rows[0]?.status !== 'ativa') {
        throw new ForbiddenException('Organização ainda não confirmou o e-mail — conclua o onboarding primeiro');
      }

      const { rows } = await this.tenantContext.query(
        `insert into despesa (organizacao_id, categoria, descricao, valor, data_despesa, observacoes, registrado_por)
         values ($1, $2, $3, $4, coalesce($5, current_date), $6, $7)
         returning ${COLUNAS}`,
        [claims.organizacaoId, dto.categoria, dto.descricao, dto.valor, dto.dataDespesa ?? null, dto.observacoes ?? null, claims.usuarioId],
      );
      await this.tenantContext.commit();
      return rows[0];
    } catch (erro) {
      await this.tenantContext.rollback();
      throw erro;
    }
  }

  async atualizar(claims: TenantClaims, id: string, dto: AtualizarDespesaDto) {
    await this.tenantContext.begin(claims);
    try {
      const { rows } = await this.tenantContext.query(
        `update despesa
            set categoria = coalesce($2, categoria),
                descricao = coalesce($3, descricao),
                valor = coalesce($4, valor),
                data_despesa = coalesce($5, data_despesa),
                observacoes = coalesce($6, observacoes)
          where id = $1
          returning ${COLUNAS}`,
        [id, dto.categoria ?? null, dto.descricao ?? null, dto.valor ?? null, dto.dataDespesa ?? null, dto.observacoes ?? null],
      );
      await this.tenantContext.commit();
      if (rows.length === 0) {
        throw new NotFoundException('Despesa não encontrada');
      }
      return rows[0];
    } catch (erro) {
      await this.tenantContext.rollback();
      throw erro;
    }
  }

  async remover(claims: TenantClaims, id: string) {
    await this.tenantContext.begin(claims);
    try {
      const { rows } = await this.tenantContext.query('delete from despesa where id = $1 returning id', [id]);
      await this.tenantContext.commit();
      if (rows.length === 0) {
        throw new NotFoundException('Despesa não encontrada');
      }
      return { ok: true as const };
    } catch (erro) {
      await this.tenantContext.rollback();
      throw erro;
    }
  }
}
