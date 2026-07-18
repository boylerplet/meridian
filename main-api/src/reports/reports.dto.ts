import { z } from 'zod';

export const deviceExportQuerySchema = z.object({
  deviceId: z.string().uuid(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'date must be YYYY-MM-DD'),
});
export type DeviceExportQueryDto = z.infer<typeof deviceExportQuerySchema>;

export const siteExportQuerySchema = z.object({
  from: z.string().datetime(),
  to: z.string().datetime(),
  machineType: z.string().optional(),
});
export type SiteExportQueryDto = z.infer<typeof siteExportQuerySchema>;

export const auditLogQuerySchema = z.object({
  scopeType: z.enum(['tenant', 'region', 'site', 'device']).optional(),
  scopeId: z.string().uuid().optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
});
export type AuditLogQueryDto = z.infer<typeof auditLogQuerySchema>;
