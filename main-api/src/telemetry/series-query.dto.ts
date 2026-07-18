import { z } from 'zod';

// The API stays "dumb" about the zoom→bucket mapping deliberately — the
// resolution ladder (raw/5min/hourly/daily) is named in
// memory-bank/frontend-requirements.md but its breakpoints aren't specified
// anywhere, so the caller passes an explicit resolution rather than the API
// guessing one from a date range.
export const RESOLUTION_INTERVALS: Record<'5min' | 'hourly' | 'daily', string> = {
  '5min': '5 minutes',
  hourly: '1 hour',
  daily: '1 day',
};

export const seriesQuerySchema = z.object({
  metric: z.string().min(1),
  from: z.string().datetime(),
  to: z.string().datetime(),
  resolution: z.enum(['raw', '5min', 'hourly', 'daily']).default('raw'),
});

export type SeriesQueryDto = z.infer<typeof seriesQuerySchema>;
