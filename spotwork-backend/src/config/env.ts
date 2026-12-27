import { z } from 'zod';

const bool = z.enum(['true', 'false']).transform((v) => v === 'true');
const origin = z.url().transform((v) => new URL(v).origin);

const schema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().default(4000),
    DATABASE_URL: z.string().min(1),
    WORKSPACE_URL: origin.default('http://localhost:3000'),
    ADMIN_URL: origin.default('http://localhost:3001'),
    JWT_SECRET: z.string().min(32),
    DATA_ENCRYPTION_KEY: z
      .string()
      .refine((v) => Buffer.from(v, 'base64').length === 32, 'must be 32 bytes, base64 encoded'),
    REQUIRE_MFA_FOR_PRIVILEGED: bool.default(true),
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).default(0),
    RATE_LIMIT_DEFAULT: z.coerce.number().int().positive().default(300),
    RATE_LIMIT_AUTH: z.coerce.number().int().positive().default(20),
    SMTP_URL: z.string().default(''),
    MAIL_FROM: z.string().default('SpotWork <no-reply@spotwork.local>'),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV !== 'production') return;
    const check = (ok: boolean, path: string, message: string) => {
      if (!ok) ctx.addIssue({ code: 'custom', path: [path], message });
    };
    check(env.SMTP_URL !== '', 'SMTP_URL', 'is required in production');
    check(env.REQUIRE_MFA_FOR_PRIVILEGED, 'REQUIRE_MFA_FOR_PRIVILEGED', 'must be true in production');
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
