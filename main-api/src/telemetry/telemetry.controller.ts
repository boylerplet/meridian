import { Controller, Get, Param, Query } from '@nestjs/common';

import { ScopedBy } from '../common/scoped-by.decorator';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { seriesQuerySchema, type SeriesQueryDto } from './series-query.dto';
import { TelemetryService } from './telemetry.service';

@Controller('devices/:id/telemetry')
export class TelemetryController {
  constructor(private readonly telemetry: TelemetryService) {}

  @ScopedBy('device')
  @Get('current')
  current(@Param('id') deviceId: string) {
    return this.telemetry.getCurrent(deviceId);
  }

  @ScopedBy('device')
  @Get('series')
  series(@Param('id') deviceId: string, @Query(new ZodValidationPipe(seriesQuerySchema)) query: SeriesQueryDto) {
    return this.telemetry.getSeries(deviceId, query);
  }
}
