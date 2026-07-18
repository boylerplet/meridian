import { BadRequestException, Body, Controller, ForbiddenException, Get, NotFoundException, Param, Patch, Query } from '@nestjs/common';

import { CurrentUser } from '../auth/current-user.decorator';
import { Roles } from '../auth/roles.decorator';
import type { AuthenticatedUser } from '../auth/types';
import { isWithinGrant } from '../common/grant-check';
import { ResourceScopeService } from '../common/resource-scope.service';
import { ScopedBy } from '../common/scoped-by.decorator';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { TelemetryService } from '../telemetry/telemetry.service';
import { compareQuerySchema, listQuerySchema, patchProcessRunSchema, type CompareQueryDto, type ListQueryDto, type PatchProcessRunDto } from './process-runs.dto';
import { ProcessRunsService } from './process-runs.service';

@Controller()
export class ProcessRunsController {
  constructor(
    private readonly processRuns: ProcessRunsService,
    private readonly telemetry: TelemetryService,
    private readonly resourceScope: ResourceScopeService,
  ) {}

  @ScopedBy('site')
  @Get('sites/:id/process-runs')
  listForSite(@Param('id') siteId: string, @Query(new ZodValidationPipe(listQuerySchema)) query: ListQueryDto) {
    return this.processRuns.listForSite(siteId, query);
  }

  @ScopedBy('device')
  @Get('devices/:id/process-runs')
  listForDevice(@Param('id') deviceId: string) {
    return this.processRuns.listForDevice(deviceId);
  }

  // Registered before the `:id` route below so Nest/Express doesn't try to
  // match "compare" as a run id. No @ScopedBy here — `ids` is a list in a
  // query param, not a single path param, so each resource is grant-checked
  // manually via the same isWithinGrant() TenancyGuard uses.
  @Get('process-runs/compare')
  async compare(@CurrentUser() user: AuthenticatedUser, @Query(new ZodValidationPipe(compareQuerySchema)) query: CompareQueryDto) {
    const runs = await this.processRuns.getMany(query.ids);
    if (runs.length !== query.ids.length) {
      throw new NotFoundException('one or more process runs not found');
    }
    if (new Set(runs.map((r) => r.machine_type_id)).size > 1) {
      throw new BadRequestException('all runs must be the same machine type — metrics aren\'t comparable across types');
    }
    for (const run of runs) {
      const chain = await this.resourceScope.resolve('device', run.device_id);
      if (!chain || !isWithinGrant(user, chain)) throw new ForbiddenException();
    }

    return Promise.all(
      runs.map(async (run) => {
        const points = await this.telemetry.getSeries(run.device_id, {
          metric: query.metric,
          from: run.started_at,
          to: run.ended_at ?? new Date().toISOString(),
          resolution: 'raw',
        });
        const startMs = new Date(run.started_at).getTime();
        return {
          runId: run.id,
          deviceId: run.device_id,
          points: points.map((p) => ({
            elapsedSeconds: Math.round((new Date(p.time).getTime() - startMs) / 1000),
            value: p.value,
          })),
        };
      }),
    );
  }

  @ScopedBy('process_run')
  @Get('process-runs/:id')
  async getOne(@Param('id') id: string) {
    const run = await this.processRuns.getOne(id);
    if (!run) throw new NotFoundException();
    return run;
  }

  @Roles('platform_admin', 'org_admin', 'regional_manager', 'site_manager')
  @ScopedBy('process_run')
  @Patch('process-runs/:id')
  async annotate(@Param('id') id: string, @Body(new ZodValidationPipe(patchProcessRunSchema)) body: PatchProcessRunDto) {
    const run = await this.processRuns.annotate(id, body.operator);
    if (!run) throw new NotFoundException();
    return run;
  }
}
