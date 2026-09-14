import { IsString, MinLength } from 'class-validator';

export class VerificarEmailDto {
  @IsString()
  @MinLength(1, { message: 'Informe o token de confirmação' })
  token!: string;
}
