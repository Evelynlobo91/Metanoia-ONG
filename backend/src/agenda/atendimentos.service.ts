import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { registrarLeitura } from '../auditoria/registrar-leitura';
import { TenantClaims, TenantContextService } from '../database/tenant-context.service';
import { AtualizarAtendimentoDto } from './dto/atualizar-atendimento.dto';
import { CriarAtendimentoDto } from './dto/criar-atendimento.dto';
import { FiltroAtendimentoDto } from './dto/filtro-atendimento.dto';

const COLUNAS = 'id, pessoa_atendida_id, tipo, data_hora, profissional_nome, status, observacoes, criado_em';

/** Leitura com o codinome da pessoa para exibição — seguro quanto a RLS: só coordenação/equipe_tecnica chegam aqui (RolesGuard), e as duas já têm select em pessoa_atendida pela própria RLS da tabela. */
const SELECT_COM_CODINOME = `select a.id, a.pessoa_atendida_id, p.codinome as pessoa_codinome, a.tipo, a.data_hora,
         a.profissional_nome, a.status, a.observacoes, a.criado_em
    from atendimento a
    join pessoa_atendida p on p.id = a.pessoa_atendida_id`;

@Injectable()
export class AtendimentosService {
  constructor(private readonly tenantContext: TenantContextService) {}

  /**
   * A listagem em si não precisa filtrar por responsável — a RLS de
   * `atendimento` (migration 0013) já só devolve, para equipe_tecnica, os
   * atendimentos de pessoas sob sua responsabilidade. Coordenação vê tudo.
   */
  async listar(claims: TenantClaims, filtro: FiltroAtendimentoDto) {
    await this.tenantContext.begin(claims);
    try {
      const { rows } = await this.tenantContext.query(
        `${SELECT_COM_CODINOME}
          where a.pessoa_atendida_id = coalesce($1, a.pessoa_atendida_id)
            and a.data_hora >= coalesce($2, '-infinity'::timestamptz)
            and a.data_hora <= coalesce($3, 'infinity'::timestamptz)
          order by a.data_hora`,
        [filtro.pessoaId ?? null, filtro.inicio ?? null, filtro.fim ?? null],
      );
      await registrarLeitura(this.tenantContext, 'atendimento', null, {
        quantidade: rows.length,
        ...(filtro.pessoaId ? { pessoaId: filtro.pessoaId } : {}),
      });
      await this.tenantContext.commit();
      return rows;
    } catch (erro) {
      await this.tenantContext.rollback();
      throw erro;
    }
  }

  /** Mesma RLS da listagem — atendimento de outra responsabilidade/organização devolve 404, não 403, para não confirmar que o id existe. */
  async buscar(claims: TenantClaims, id: string) {
    await this.tenantContext.begin(claims);
    try {
      const { rows } = await this.tenantContext.query(
        `${SELECT_COM_CODINOME}
          where a.id = $1`,
        [id],
      );
      if (rows.length > 0) {
        await registrarLeitura(this.tenantContext, 'atendimento', id);
      }
      await this.tenantContext.commit();
      if (rows.length === 0) {
        throw new NotFoundException('Atendimento não encontrado');
      }
      return rows[0];
    } catch (erro) {
      await this.tenantContext.rollback();
      throw erro;
    }
  }

  async criar(claims: TenantClaims, dto: CriarAtendimentoDto) {
    await this.tenantContext.begin(claims);
    try {
      // Checagem explícita (mensagem limpa) além do RLS: um INSERT que a
      // policy rejeitaria não devolve "0 linhas" como um UPDATE — estoura um
      // erro de banco não tratado se não checarmos antes (mesmo raciocínio
      // de PessoasService.criar para organização pendente, #9/#40).
      if (claims.papel === 'equipe_tecnica') {
        const responsavel = await this.tenantContext.query(
          'select 1 from pessoa_atendida where id = $1 and responsavel_id = $2',
          [dto.pessoaId, claims.usuarioId],
        );
        if (responsavel.rows.length === 0) {
          throw new ForbiddenException('Você só pode agendar atendimento para pessoas sob sua responsabilidade');
        }
      } else {
        const pessoa = await this.tenantContext.query('select 1 from pessoa_atendida where id = $1', [dto.pessoaId]);
        if (pessoa.rows.length === 0) {
          throw new NotFoundException('Pessoa não encontrada');
        }
      }

      const { rows } = await this.tenantContext.query(
        `insert into atendimento (organizacao_id, pessoa_atendida_id, tipo, data_hora, profissional_nome, observacoes, criado_por)
         values ($1, $2, $3, $4, $5, $6, $7)
         returning ${COLUNAS}`,
        [claims.organizacaoId, dto.pessoaId, dto.tipo, dto.dataHora, dto.profissionalNome, dto.observacoes ?? null, claims.usuarioId],
      );
      await this.tenantContext.commit();
      return rows[0];
    } catch (erro) {
      await this.tenantContext.rollback();
      throw erro;
    }
  }

  async atualizar(claims: TenantClaims, id: string, dto: AtualizarAtendimentoDto) {
    await this.tenantContext.begin(claims);
    try {
      const { rows } = await this.tenantContext.query(
        `update atendimento
            set tipo = coalesce($2, tipo),
                data_hora = coalesce($3, data_hora),
                profissional_nome = coalesce($4, profissional_nome),
                observacoes = coalesce($5, observacoes)
          where id = $1 and status = 'agendado'
          returning ${COLUNAS}`,
        [id, dto.tipo ?? null, dto.dataHora ?? null, dto.profissionalNome ?? null, dto.observacoes ?? null],
      );
      await this.tenantContext.commit();
      if (rows.length === 0) {
        throw new NotFoundException('Atendimento não encontrado ou já cancelado');
      }
      return rows[0];
    } catch (erro) {
      await this.tenantContext.rollback();
      throw erro;
    }
  }

  async cancelar(claims: TenantClaims, id: string) {
    await this.tenantContext.begin(claims);
    try {
      const { rows } = await this.tenantContext.query(
        `update atendimento set status = 'cancelado' where id = $1 and status = 'agendado' returning ${COLUNAS}`,
        [id],
      );
      await this.tenantContext.commit();
      if (rows.length === 0) {
        throw new NotFoundException('Atendimento não encontrado ou já cancelado');
      }
      return rows[0];
    } catch (erro) {
      await this.tenantContext.rollback();
      throw erro;
    }
  }
}
