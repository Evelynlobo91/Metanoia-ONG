import 'reflect-metadata';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { origensCors } from './cors.util';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  // Origens do frontend: lista separada por vírgula, com curinga para os
  // subdomínios das organizações (ver cors.util.ts e .env.example).
  app.enableCors({ origin: origensCors(process.env.CORS_ORIGIN) });
  await app.listen(process.env.PORT ?? 3000);
}
bootstrap();
