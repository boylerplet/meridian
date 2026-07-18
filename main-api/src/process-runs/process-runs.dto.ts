import { z } from 'zod';

export const listQuerySchema = z.object({
  status: z.enum(['in_progress', 'completed']).optional(),
  deviceId: z.string().uuid().optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
});
export type ListQueryDto = z.infer<typeof listQuerySchema>;

export const compareQuerySchema = z.object({
  ids: z
    .string()
    .min(1)
    .transform((s) => s.split(',').map((x) => x.trim()))
    .pipe(z.array(z.string().uuid()).min(2, 'compare needs at least 2 run ids')),
  metric: z.string().min(1),
});
export type CompareQueryDto = z.infer<typeof compareQuerySchema>;

export const patchProcessRunSchema = z.object({
  operator: z.string().min(1).max(200),
});
export type PatchProcessRunDto = z.infer<typeof patchProcessRunSchema>;
