import { IsString } from 'class-validator';

export class RefreshDto {
  @IsString({ message: 'Informe o refresh token' })
  refreshToken!: string;
}
