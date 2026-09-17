import { IsIn, IsOptional, IsString, MinLength } from 'class-validator';
import { PAPEIS_ATRIBUIVEIS_PELA_ORGANIZACAO } from './criar-usuario.dto';

export class AtualizarUsuarioDto {
  @IsOptional()
  @IsString()
  @MinLength(1, { message: 'Informe um nome' })
  nome?: string;

  @IsOptional()
  @IsString()
  telefone?: string;

  @IsOptional()
  @IsIn(PAPEIS_ATRIBUIVEIS_PELA_ORGANIZACAO, { message: 'Selecione um perfil de acesso válido' })
  papel?: (typeof PAPEIS_ATRIBUIVEIS_PELA_ORGANIZACAO)[number];
}
