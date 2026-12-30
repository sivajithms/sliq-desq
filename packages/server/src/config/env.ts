import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Load repo-root .env even when npm runs workspace scripts with cwd=packages/server
dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });

const booleanString = z
  .enum(['true', 'false'])
  .default('false')
  .transform((value) => value === 'true');

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  DATABASE_URL: z
    .string()
    .min(1, 'DATABASE_URL is required')
    .default('postgres://sliqdesk:sliqdesk_dev_password@localhost:5433/sliqdesk'),
  SESSION_COOKIE_NAME: z.string().min(1).default('sliqdesk_session'),
  SESSION_TTL_HOURS: z.coerce.number().int().min(1).max(720).default(168),
  COOKIE_SECURE: booleanString,
  SEED_ON_STARTUP: z
    .enum(['true', 'false'])
    .default('true')
    .transform((value) => value === 'true'),
  SEED_DEFAULT_PASSWORD: z.string().min(8).default('Password123!'),
  SLA_HIGH_MINUTES: z.coerce.number().positive().default(2),
  SLA_URGENT_MINUTES: z.coerce.number().positive().default(1),
  SLA_POLL_INTERVAL_SECONDS: z.coerce.number().int().min(1).max(300).default(10),
});

export type AppEnv = z.infer<typeof envSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): AppEnv {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${details}`);
  }
  return parsed.data;
}
