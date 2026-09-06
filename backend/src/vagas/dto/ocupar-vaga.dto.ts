import { IsUUID } from 'class-validator';

export class OcuparVagaDto {
  @IsUUID()
  pessoaId!: string;
}
