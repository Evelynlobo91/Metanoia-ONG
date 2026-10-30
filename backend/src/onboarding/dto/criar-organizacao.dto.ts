import { IsEmail, IsOptional, IsString, IsUUID, Matches, MinLength } from 'class-validator';
import { FORMATO_SLUG } from '../slug.util';

export class CriarOrganizacaoDto {
  @IsString()
  @MinLength(1, { message: 'Informe o nome da organização' })
  nome!: string;

  @IsOptional()
  @IsString()
  @Matches(FORMATO_SLUG, {
    message: 'Slug deve conter só letras minúsculas, números e hífen (não podem ser no começo/fim nem duplos)',
  })
  slug?: string;

  @IsUUID(undefined, { message: 'Selecione um tipo de organização válido' })
  tipoOrganizacaoId!: string;

  @IsEmail({}, { message: 'Informe um e-mail válido' })
  email!: string;

  @IsString()
  @MinLength(1, { message: 'Informe uma senha' })
  senha!: string;
}
