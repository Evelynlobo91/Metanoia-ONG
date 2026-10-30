import { IsEmail, IsOptional, IsString, Matches, MinLength } from 'class-validator';
import { FORMATO_SLUG } from '../../onboarding/slug.util';

export class LoginDto {
  @IsEmail({}, { message: 'Informe um e-mail válido' })
  email!: string;

  @IsString()
  @MinLength(1, { message: 'Informe a senha' })
  senha!: string;

  @IsOptional()
  @IsString()
  codigoMfa?: string;

  /** Slug do subdomínio em que o login acontece (#39/#40). Ausente no domínio principal. */
  @IsOptional()
  @Matches(FORMATO_SLUG, { message: 'Endereço de organização inválido' })
  organizacaoSlug?: string;
}
