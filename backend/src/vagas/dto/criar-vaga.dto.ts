import { IsString, MinLength } from 'class-validator';

export class CriarVagaDto {
  @IsString()
  @MinLength(1)
  identificador!: string;
}
