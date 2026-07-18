import { Controller, Get, HttpException, HttpStatus, Inject } from '@nestjs/common';
import type { Pool } from 'pg';

import { Public } from '../auth/public.decorator';
import { PLATFORM_DB_POOL, TIMESCALE_DB_POOL } from '../database/database.constants';

@Controller('health')
export class HealthController {
  constructor(
    @Inject(PLATFORM_DB_POOL) private readonly platformPool: Pool,
    @Inject(TIMESCALE_DB_POOL) private readonly timescalePool: Pool,
  ) {}

  @Public()
  @Get()
  async check() {
    const [platform, timescale] = await Promise.allSettled([
      this.platformPool.query('SELECT 1'),
      this.timescalePool.query('SELECT 1'),
    ]);

    const result = {
      status: platform.status === 'fulfilled' && timescale.status === 'fulfilled' ? 'ok' : 'degraded',
      platformDb: platform.status,
      timescaleDb: timescale.status,
      timestamp: new Date().toISOString(),
    };

    if (result.status !== 'ok') {
      throw new HttpException(result, HttpStatus.SERVICE_UNAVAILABLE);
    }
    return result;
  }
}
