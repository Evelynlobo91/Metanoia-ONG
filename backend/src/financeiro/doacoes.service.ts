import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { TenantClaims, TenantContextService } from '../database/tenant-context.service';
import { AtualizarDoacaoDto } from './dto/atualizar-doacao.dto';
import { CriarDoacaoDto } from './dto/criar-doacao.dto';
import { FiltroPeriodoDto } from './dto/filtro-periodo.dto';

// data_doacao::text — sem o cast, o driver do Postgres devolve `date` como
// objeto Date do JS, que vira timestamp ISO completo (com T00:00:00.000Z) ao
// serializar para JSON, não "AAAA-MM-DD".
const COLUNAS = "id, tipo, valor, descricao, doador_nome, data_doacao::text as data_doacao, observacoes, criado_em";

@Injectable()
export class DoacoesService {
  constructor(private readonly tenantContext: TenantContextService) {}

  async listar(claims: TenantClaims, filtro: FiltroPeriodoDto) {
    await this.tenantContext.begin(claims);
    try {
      const { rows } = await this.tenantContext.query(
        `select ${COLUNAS} from doacao
          where data_doacao >= coalesce($1, '-infinity'::date)
            and data_doacao <= coalesce($2, 'infinity'::date)
          order by data_doacao desc, criado_em desc`,
        [filtro.inicio ?? null, filtro.fim ?? null],
      );
      await this.tenantContext.commit();
      return rows;
    } catch (erro) {
      await this.tenantContext.rollback();
      throw erro;
    }
  }

  async criar(claims: TenantClaims, dto: CriarDoacaoDto) {
    await this.tenantContext.begin(claims);
    try {
      // Checagem explícita (mensagem 403 limpa) além do RLS (organizacao_esta_ativa,
      // 0012/0008) — que rejeitaria o INSERT de qualquer forma, mas com um
      // erro de banco não tratado, não um HttpException legível (ver #9).
      const org = await this.tenantContext.query<{ status: string }>('select status from organizacao where id = $1', [
        claims.organizacaoId,
      ]);
      if (org.rows[0]?.status !== 'ativa') {
        throw new ForbiddenException('Organização ainda não confirmou o e-mail — conclua o onboarding primeiro');
      }

      const { rows } = await this.tenantContext.query(
        `insert into doacao (organizacao_id, tipo, valor, descricao, doador_nome, data_doacao, observacoes, registrado_por)
         values ($1, $2, $3, $4, $5, coalesce($6, current_date), $7, $8)
         returning ${COLUNAS}`,
        [
          claims.organizacaoId,
          dto.tipo,
          dto.valor ?? null,
          dto.descricao ?? null,
          dto.doadorNome ?? null,
          dto.dataDoacao ?? null,
          dto.observacoes ?? null,
          claims.usuarioId,
        ],
      );
      await this.tenantContext.commit();
      return rows[0];
    } catch (erro) {
      await this.tenantContext.rollback();
      throw erro;
    }
  }

  async atualizar(claims: TenantClaims, id: string, dto: AtualizarDoacaoDto) {
    await this.tenantContext.begin(claims);
    try {
      const { rows } = await this.tenantContext.query(
        `update doacao
            set valor = coalesce($2, valor),
                descricao = coalesce($3, descricao),
                doador_nome = coalesce($4, doador_nome),
                data_doacao = coalesce($5, data_doacao),
                observacoes = coalesce($6, observacoes)
          where id = $1
          returning ${COLUNAS}`,
        [id, dto.valor ?? null, dto.descricao ?? null, dto.doadorNome ?? null, dto.dataDoacao ?? null, dto.observacoes ?? null],
      );
      await this.tenantContext.commit();
      if (rows.length === 0) {
        throw new NotFoundException('Doação não encontrada');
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
      const { rows } = await this.tenantContext.query('delete from doacao where id = $1 returning id', [id]);
      await this.tenantContext.commit();
      if (rows.length === 0) {
        throw new NotFoundException('Doação não encontrada');
      }
      return { ok: true as const };
    } catch (erro) {
      await this.tenantContext.rollback();
      throw erro;
    }
  }
}
