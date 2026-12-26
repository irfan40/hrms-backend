import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const boolFlag = z
  .enum(['true', 'false', '1', '0'])
  .optional()
  .transform((v) => v === 'true' || v === '1');

const envSchema = z
  .object({
    PORT: z.coerce.number().int().positive().default(5000),
    MONGODB_URI: z.string().min(1).default('mongodb://127.0.0.1:27017/hr_module_notifications'),
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),

    // Comma-separated list of allowed browser origins. '*' is refused in production.
    CORS_ORIGIN: z.string().default('http://localhost:5173'),

    // Secret used to sign access tokens. Must be at least 32 characters; no fallback.
    JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
    // Access-token lifetime in seconds (default 8 hours).
    JWT_EXPIRES_IN: z.coerce.number().int().positive().default(8 * 60 * 60),

    // Optional first-run administrator. Created only when no Admin user exists yet.
    BOOTSTRAP_ADMIN_USERNAME: z.string().min(2).optional(),
    BOOTSTRAP_ADMIN_PASSWORD: z.string().min(12, 'BOOTSTRAP_ADMIN_PASSWORD must be at least 12 characters').optional(),
    BOOTSTRAP_ADMIN_NAME: z.string().default('System Administrator'),
    BOOTSTRAP_ADMIN_EMAIL: z.string().email().optional(),

    // Login hardening
    AUTH_MAX_FAILED_ATTEMPTS: z.coerce.number().int().positive().default(5),
    AUTH_LOCKOUT_MINUTES: z.coerce.number().int().positive().default(15),

    // Number of reverse proxies in front of the app (for correct client IPs in rate limiting).
    TRUST_PROXY: z.coerce.number().int().min(0).default(0),

    // Request body size limit, e.g. "1mb".
    BODY_LIMIT: z.string().default('1mb'),

    // Demo data seeding on empty collections. Never enable in production.
    ENABLE_DEMO_SEED: boolFlag,
    // Allows the destructive admin purge endpoint (Admin role still required).
    ENABLE_DATA_PURGE: boolFlag,

    // LetGetIn single sign-on (optional). When unset, the exchange endpoint is disabled.
    LETGETIN_API_URL: z.string().url().optional(),

    // Integrations (optional)
    GEMINI_API_KEY: z.string().optional(),
    SMTP_HOST: z.string().optional(),
    SMTP_USER: z.string().optional(),
    TWILIO_ACCOUNT_SID: z.string().optional(),
    TWILIO_AUTH_TOKEN: z.string().optional(),
    TWILIO_PHONE_NUMBER: z.string().optional(),
    WHATSAPP_API_TOKEN: z.string().optional(),
    WHATSAPP_PHONE_NUMBER_ID: z.string().optional(),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === 'production') {
      const origins = env.CORS_ORIGIN.split(',').map((o) => o.trim()).filter(Boolean);
      if (origins.length === 0 || origins.includes('*')) {
        ctx.addIssue({
          code: 'custom',
          path: ['CORS_ORIGIN'],
          message: 'CORS_ORIGIN must list explicit origins in production ("*" is not allowed)',
        });
      }
      if (env.ENABLE_DEMO_SEED) {
        ctx.addIssue({
          code: 'custom',
          path: ['ENABLE_DEMO_SEED'],
          message: 'ENABLE_DEMO_SEED must not be enabled in production',
        });
      }
    }
    if (env.BOOTSTRAP_ADMIN_USERNAME && !env.BOOTSTRAP_ADMIN_PASSWORD) {
      ctx.addIssue({
        code: 'custom',
        path: ['BOOTSTRAP_ADMIN_PASSWORD'],
        message: 'BOOTSTRAP_ADMIN_PASSWORD is required when BOOTSTRAP_ADMIN_USERNAME is set',
      });
    }
  });

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const issues = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
  // Do not print values: they may contain secrets.
  console.error(`Invalid environment configuration:\n${issues}`);
  throw new Error('Invalid environment configuration');
}

export const config = parsed.data;
export type AppConfig = typeof config;
