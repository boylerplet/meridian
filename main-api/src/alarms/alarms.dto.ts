import { z } from 'zod';

export const alarmListQuerySchema = z.object({
  severity: z.enum(['info', 'warning', 'critical']).optional(),
  status: z.enum(['open', 'acknowledged', 'resolved']).optional(),
  deviceId: z.string().uuid().optional(),
  machineType: z.string().optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
});
export type AlarmListQueryDto = z.infer<typeof alarmListQuerySchema>;
