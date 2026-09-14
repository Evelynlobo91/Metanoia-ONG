import { IsString, MinLength } from 'class-validator';

export class CriarVagaDto {
  @IsString()
  @MinLength(1, { message: 'Informe um identificador para a vaga' })
  identificador!: string;
}
