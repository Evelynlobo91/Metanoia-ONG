import { IsEmail, IsOptional, IsString, IsUUID, Matches, MinLength } from 'class-validator';

export class CriarOrganizacaoDto {
  @IsString()
  @MinLength(1)
  nome!: string;

  @IsOptional()
  @IsString()
  @Matches(/^[a-z0-9](-?[a-z0-9])*$/, {
    message: 'slug deve conter só letras minúsculas, números e hífen (não podem ser no começo/fim nem duplos)',
  })
  slug?: string;

  @IsUUID()
  tipoOrganizacaoId!: string;

  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(1)
  senha!: string;
}
