import { IsString, MinLength } from 'class-validator';

export class AtualizarOrganizacaoDto {
  @IsString()
  @MinLength(1, { message: 'Informe o nome da organização' })
  nome!: string;
}
