import { z } from 'zod';

// Fail-fast env validation — mirrors internal-portal/backend's convention of
// throwing before the app even starts listening, just centralized into one
// schema instead of scattered per-consumer checks (internal-portal predates
// this being worth centralizing; this service starts with more env vars than
// that one did on day one, so it's worth it here).
const boolFromString = z
  .enum(['true', 'false'])
  .default('false')
  .transform((v) => v === 'true');

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(4100),

    PLATFORM_DB_HOST: z.string().default('postgres'),
    PLATFORM_DB_PORT: z.coerce.number().int().positive().default(5432),
    PLATFORM_DB_NAME: z.string().default('meridian'),
    PLATFORM_DB_USER: z.string().default('meridian'),
    PLATFORM_DB_PASSWORD: z.string().min(1, 'PLATFORM_DB_PASSWORD env var is required — never hardcode secrets'),
    PLATFORM_DB_POOL_MAX: z.coerce.number().int().positive().default(10),

    TIMESCALE_DB_HOST: z.string().default('timescaledb'),
    TIMESCALE_DB_PORT: z.coerce.number().int().positive().default(5432),
    TIMESCALE_DB_NAME: z.string().default('meridian'),
    TIMESCALE_DB_USER: z.string().default('meridian'),
    TIMESCALE_DB_PASSWORD: z.string().min(1, 'TIMESCALE_DB_PASSWORD env var is required — never hardcode secrets'),
    TIMESCALE_DB_POOL_MAX: z.coerce.number().int().positive().default(10),

    // Signs the stub auth JWT (see src/auth/stub-token-verifier.ts). Swapped
    // out entirely once real Keycloak/Authentik integration lands.
    AUTH_JWT_SECRET: z.string().min(1, 'AUTH_JWT_SECRET env var is required — never hardcode secrets'),

    // /auth/dev-login mints a stub JWT for any seeded user with no password
    // check at all — a real auth-bypass risk if this ever reached a
    // production-like deploy. Hard-fail at boot rather than a soft route
    // guard: see main.ts.
    ENABLE_DEV_LOGIN: boolFromString,

    BATCH_DETECTOR_INITIAL_LOOKBACK_HOURS: z.coerce.number().int().positive().default(24),
  })
  .refine((env) => !(env.ENABLE_DEV_LOGIN && env.NODE_ENV === 'production'), {
    message: 'ENABLE_DEV_LOGIN must not be true when NODE_ENV=production — this route has no password check',
    path: ['ENABLE_DEV_LOGIN'],
  });

export type AppConfig = z.infer<typeof envSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const result = envSchema.safeParse(env);
  if (!result.success) {
    const issues = result.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
    // eslint-disable-next-line no-console
    console.error(`Invalid environment configuration:\n${issues}`);
    process.exit(1);
  }
  return result.data;
}
