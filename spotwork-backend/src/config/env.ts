import { z } from 'zod';

const origin = z.url().transform((v) => new URL(v).origin);

const schema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().default(4000),
    DATABASE_URL: z.string().min(1),
    WORKSPACE_URL: origin.default('http://localhost:3000'),
    ADMIN_URL: origin.default('http://localhost:3001'),
    JWT_SECRET: z.string().min(32),
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).default(0),
    RATE_LIMIT_DEFAULT: z.coerce.number().int().positive().default(300),
    RATE_LIMIT_AUTH: z.coerce.number().int().positive().default(20),
    SMTP_URL: z.string().default(''),
    MAIL_FROM: z.string().default('SpotWork <no-reply@spotwork.local>'),
    /** Both or neither. Without them, browsers are not sent notifications. */
    VAPID_PUBLIC_KEY: z.string().default(''),
    VAPID_PRIVATE_KEY: z.string().default(''),
    /** Files go to Azure when it is set, and otherwise to this folder. */
    STORAGE_DIR: z.string().default(''),
    AZURE_STORAGE_CONNECTION_STRING: z.string().default(''),
    AZURE_STORAGE_CONTAINER: z.string().min(3).default('spotwork'),
    /** Checks every file for viruses. Without it, files are kept unchecked. */
    CLAMAV_HOST: z.string().default(''),
    CLAMAV_PORT: z.coerce.number().int().default(3310),
    MAX_FILE_MB: z.coerce.number().int().min(1).max(200).default(25),
    /** For calls between different networks, comma separated: stun:host:3478, and turn:host:3478 with the secret it shares with SpotWork. */
    STUN_URLS: z.string().default(''),
    TURN_URLS: z.string().default(''),
    TURN_SECRET: z.string().default(''),
    /** Without a key, SpotWork AI says that it is not set up. An administrator still has to turn it on. */
    ANTHROPIC_API_KEY: z.string().default(''),
    /** Only to go through a proxy, or for tests. */
    ANTHROPIC_BASE_URL: z.union([z.literal(''), z.url()]).default(''),
    AI_MODEL: z.string().min(1).default('claude-opus-5-6'),
    /** Opens /health/checks and /health/metrics to a monitoring service. Without it they do not exist. */
    MONITOR_TOKEN: z.union([z.literal(''), z.string().min(20)]).default(''),
    /** Where the backup job says when it last finished. */
    BACKUP_STATUS_FILE: z.string().default(''),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  })
  .superRefine((env, ctx) => {
    if (!env.VAPID_PUBLIC_KEY !== !env.VAPID_PRIVATE_KEY) ctx.addIssue({ code: 'custom', path: ['VAPID_PRIVATE_KEY'], message: 'must be set together with VAPID_PUBLIC_KEY' });
    if (env.TURN_URLS && env.TURN_SECRET.length < 16) ctx.addIssue({ code: 'custom', path: ['TURN_SECRET'], message: 'of at least 16 characters is needed with TURN_URLS' });
    if (env.NODE_ENV !== 'production') return;
    const check = (ok: boolean, path: string, message: string) => {
      if (!ok) ctx.addIssue({ code: 'custom', path: [path], message });
    };
    check(env.SMTP_URL !== '', 'SMTP_URL', 'is required in production');
    check(env.AZURE_STORAGE_CONNECTION_STRING !== '' || env.STORAGE_DIR !== '', 'STORAGE_DIR', 'or AZURE_STORAGE_CONNECTION_STRING is required in production');
    check(env.CLAMAV_HOST !== '', 'CLAMAV_HOST', 'is required in production');
    check(env.WORKSPACE_URL.startsWith('https://'), 'WORKSPACE_URL', 'must use https in production');
    check(env.ADMIN_URL.startsWith('https://'), 'ADMIN_URL', 'must use https in production');
  });

export type Env = z.infer<typeof schema>;
export const ENV = Symbol('ENV');

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    // Names and reasons only: never echo the values.
    const issues = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Invalid environment configuration:\n${issues.join('\n')}`);
  }
  return parsed.data;
}
