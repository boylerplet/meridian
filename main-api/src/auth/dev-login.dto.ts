import { z } from 'zod';

export const devLoginSchema = z
  .object({
    email: z.string().email(),
    role: z.enum(['platform_admin', 'org_admin', 'regional_manager', 'site_manager', 'operator']),
    displayName: z.string().min(1).default('Dev User'),
    tenantSlug: z.string().optional(),
    regionId: z.string().uuid().optional(),
    siteId: z.string().uuid().optional(),
  })
  .refine((v) => v.role === 'platform_admin' || !!v.tenantSlug, {
    message: 'tenantSlug is required for every role except platform_admin',
    path: ['tenantSlug'],
  })
  .refine((v) => v.role !== 'regional_manager' || !!v.regionId, {
    message: 'regionId is required for role=regional_manager',
    path: ['regionId'],
  })
  .refine((v) => !['site_manager', 'operator'].includes(v.role) || !!v.siteId, {
    message: 'siteId is required for role=site_manager or role=operator',
    path: ['siteId'],
  });

export type DevLoginDto = z.infer<typeof devLoginSchema>;
