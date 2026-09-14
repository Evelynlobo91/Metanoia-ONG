import { IsEmail, IsString, MinLength } from 'class-validator';

export class IniciarMfaDto {
  @IsEmail({}, { message: 'Informe um e-mail válido' })
  email!: string;

  @IsString()
  @MinLength(1, { message: 'Informe a senha' })
  senha!: string;
}
