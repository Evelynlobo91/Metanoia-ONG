import { IsUUID } from 'class-validator';

export class OcuparVagaDto {
  @IsUUID(undefined, { message: 'Selecione uma pessoa válida' })
  pessoaId!: string;
}
