import { Global, Module } from '@nestjs/common';

import { APP_CONFIG } from './config.constants';
import { loadConfig } from './env.schema';

@Global()
@Module({
  providers: [{ provide: APP_CONFIG, useValue: loadConfig() }],
  exports: [APP_CONFIG],
})
export class ConfigModule {}
