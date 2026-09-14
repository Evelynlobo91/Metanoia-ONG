import { IsObject } from 'class-validator';

/** Chaves dinâmicas (chave_termo -> valor) — validação de conteúdo fica no serviço. */
export class UpsertTermosDto {
  @IsObject({ message: 'Informe os termos como um objeto chave/valor' })
  termos!: Record<string, string>;
}
