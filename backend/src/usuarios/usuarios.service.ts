import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import * as argon2 from 'argon2';
import { validarSenhaForte } from '../auth/password.util';
import { TenantClaims, TenantContextService } from '../database/tenant-context.service';
import { AtualizarUsuarioDto } from './dto/atualizar-usuario.dto';
import { CriarUsuarioDto } from './dto/criar-usuario.dto';

const COLUNAS_SEGURAS = 'id, nome, email, telefone, papel, status, criado_em';

@Injectable()
export class UsuariosService {
  constructor(private readonly tenantContext: TenantContextService) {}

  /** Nunca seleciona senha_hash, mfa_secret nem os campos de bloqueio de login — só o necessário para gerenciar a conta. */
  async listar(claims: TenantClaims) {
    await this.tenantContext.begin(claims);
    try {
      const { rows } = await this.tenantContext.query(
        `select ${COLUNAS_SEGURAS} from usuario order by nome`,
      );
      await this.tenantContext.commit();
      return rows;
    } catch (erro) {
      await this.tenantContext.rollback();
      throw erro;
    }
  }

  async criar(claims: TenantClaims, dto: CriarUsuarioDto) {
    const errosSenha = validarSenhaForte(dto.senha);
    if (errosSenha.length > 0) {
      throw new BadRequestException(errosSenha);
    }

    const senhaHash = await argon2.hash(dto.senha);

    await this.tenantContext.begin(claims);
    try {
      const { rows } = await this.tenantContext.query(
        `insert into usuario (organizacao_id, email, senha_hash, nome, telefone, papel)
         values ($1, $2, $3, $4, $5, $6)
         returning ${COLUNAS_SEGURAS}`,
        [claims.organizacaoId, dto.email, senhaHash, dto.nome, dto.telefone ?? null, dto.papel],
      );
      await this.tenantContext.commit();
      return rows[0];
    } catch (erro: any) {
      await this.tenantContext.rollback();
      if (erro.code === '23505' && erro.constraint === 'usuario_email_key') {
        throw new BadRequestException('Já existe uma conta com esse e-mail');
      }
      throw erro;
    }
  }

  async atualizar(claims: TenantClaims, id: string, dto: AtualizarUsuarioDto) {
    await this.tenantContext.begin(claims);
    try {
      const { rows } = await this.tenantContext.query(
        `update usuario
            set nome = coalesce($2, nome),
                telefone = coalesce($3, telefone),
                papel = coalesce($4, papel),
                atualizado_em = now()
          where id = $1
          returning ${COLUNAS_SEGURAS}`,
        [id, dto.nome ?? null, dto.telefone ?? null, dto.papel ?? null],
      );
      await this.tenantContext.commit();
      if (rows.length === 0) {
        throw new NotFoundException('Conta não encontrada');
      }
      return rows[0];
    } catch (erro) {
      await this.tenantContext.rollback();
      throw erro;
    }
  }

  /**
   * Roda via função SECURITY DEFINER (migration 0010) porque a política de
   * `sessao_refresh_token` (0004) é estritamente pessoal — nem coordenação
   * consegue revogar a sessão de outra conta por um UPDATE direto. A função
   * faz a mudança de status E a revogação de sessão juntas, e por conta
   * própria confirma que quem chama é coordenação da mesma organização
   * (não confia em parâmetro nenhum além do id alvo).
   */
  async desativar(claims: TenantClaims, id: string) {
    await this.tenantContext.begin(claims);
    try {
      const { rows } = await this.tenantContext.query<{ id: string; status: string }>(
        'select id, status from desativar_usuario($1)',
        [id],
      );
      await this.tenantContext.commit();
      if (rows.length === 0) {
        throw new NotFoundException('Conta não encontrada ou já desativada');
      }
      return rows[0];
    } catch (erro) {
      await this.tenantContext.rollback();
      throw erro;
    }
  }
}
