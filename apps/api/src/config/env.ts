import { z } from 'zod';

const secret = z.string().min(32, 'must be at least 32 characters');

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().url(),
  REDIS_URL: z.string().url().default('redis://localhost:6379'),
  JWT_ACCESS_SECRET: secret,
  SERVICE_TOKEN_SECRET: secret,
  GITHUB_WEBHOOK_SECRET: z.string().min(16),
  // Accepts a bare host:port (as Render's private-network references give) and adds http://.
  ANALYTICS_URL: z
    .string()
    .default('http://localhost:8000')
    .transform((v) => (/^https?:\/\//.test(v) ? v : `http://${v}`))
    .pipe(z.string().url()),
  ATTACHMENTS_DIR: z.string().default('./storage/attachments'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(7),
  LOGIN_RATE_LIMIT: z.coerce.number().int().positive().default(10),
  // Single-process mode for hosts without background workers or release steps (see render.yaml).
  RUN_JOBS_IN_API: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  MIGRATE_ON_START: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  SEED_DEMO_DATA: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
});

export type Env = z.infer<typeof schema>;

/** Fails fast at startup with a readable list of bad settings (never prints their values). */
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid configuration: ${problems}`);
  }
  return parsed.data;
}

export const env = loadEnv();
