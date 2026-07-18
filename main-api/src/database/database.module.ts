import { Global, Module, OnModuleDestroy } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { Pool } from 'pg';

import { APP_CONFIG } from '../config/config.constants';
import type { AppConfig } from '../config/env.schema';
import { PLATFORM_DB_POOL, TIMESCALE_DB_POOL } from './database.constants';

@Global()
@Module({
  providers: [
    {
      provide: PLATFORM_DB_POOL,
      useFactory: (config: AppConfig) =>
        new Pool({
          host: config.PLATFORM_DB_HOST,
          port: config.PLATFORM_DB_PORT,
          database: config.PLATFORM_DB_NAME,
          user: config.PLATFORM_DB_USER,
          password: config.PLATFORM_DB_PASSWORD,
          max: config.PLATFORM_DB_POOL_MAX,
        }),
      inject: [APP_CONFIG],
    },
    {
      provide: TIMESCALE_DB_POOL,
      useFactory: (config: AppConfig) =>
        new Pool({
          host: config.TIMESCALE_DB_HOST,
          port: config.TIMESCALE_DB_PORT,
          database: config.TIMESCALE_DB_NAME,
          user: config.TIMESCALE_DB_USER,
          password: config.TIMESCALE_DB_PASSWORD,
          max: config.TIMESCALE_DB_POOL_MAX,
        }),
      inject: [APP_CONFIG],
    },
  ],
  exports: [PLATFORM_DB_POOL, TIMESCALE_DB_POOL],
})
export class DatabaseModule implements OnModuleDestroy {
  constructor(private readonly moduleRef: ModuleRef) {}

  async onModuleDestroy(): Promise<void> {
    const platformPool = this.moduleRef.get<Pool>(PLATFORM_DB_POOL, { strict: false });
    const timescalePool = this.moduleRef.get<Pool>(TIMESCALE_DB_POOL, { strict: false });
    // Test doubles (FakePool) don't implement .end() — only close real pools.
    await Promise.all(
      [platformPool, timescalePool].map((pool) => (typeof pool?.end === 'function' ? pool.end() : undefined)),
    );
  }
}
