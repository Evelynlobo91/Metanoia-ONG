import { IsObject } from 'class-validator';

/** Chaves dinâmicas (chave_termo -> valor) — validação de conteúdo fica no serviço. */
export class UpsertTermosDto {
  @IsObject()
  termos!: Record<string, string>;
}
