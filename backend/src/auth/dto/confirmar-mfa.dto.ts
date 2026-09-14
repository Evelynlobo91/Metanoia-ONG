import { IsEmail, IsString, MinLength } from 'class-validator';

export class ConfirmarMfaDto {
  @IsEmail({}, { message: 'Informe um e-mail válido' })
  email!: string;

  @IsString()
  @MinLength(1, { message: 'Informe a senha' })
  senha!: string;

  @IsString()
  @MinLength(1, { message: 'Informe o código gerado pelo aplicativo autenticador' })
  codigo!: string;
}
