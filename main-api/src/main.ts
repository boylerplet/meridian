import 'reflect-metadata';

import { NestFactory } from '@nestjs/core';

import { AppModule } from './app.module';
import { APP_CONFIG } from './config/config.constants';
import type { AppConfig } from './config/env.schema';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  const config = app.get<AppConfig>(APP_CONFIG);

  app.enableCors({ credentials: true });

  await app.listen(config.PORT);
  // eslint-disable-next-line no-console
  console.log(`main-api listening on :${config.PORT} (NODE_ENV=${config.NODE_ENV})`);
}

bootstrap();
