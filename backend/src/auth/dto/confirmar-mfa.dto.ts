import { IsEmail, IsString, MinLength } from 'class-validator';

export class ConfirmarMfaDto {
  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(1)
  senha!: string;

  @IsString()
  @MinLength(1)
  codigo!: string;
}
