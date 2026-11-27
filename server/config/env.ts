import "server-only";
import { z } from "zod";

const optionalBoolean = z
  .enum(["true", "false"])
  .default("true")
  .transform((value) => value === "true");

const optionalNumber = (fallback: number) =>
  z.coerce.number().int().positive().default(fallback);

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  MONGODB_URI: z.string().min(1).optional(),
  APP_URL: z.url().default("http://localhost:3000"),
  SESSION_SECRET: z.string().min(32).optional(),
  SESSION_COOKIE_NAME: z.string().default("formup_session"),
  GEMINI_API_KEY: z.string().min(1).optional(),
  GEMINI_MODEL: z.string().min(1).optional(),
  GEMINI_IMAGE_MODEL: z.string().min(1).optional(),
  STRIPE_SECRET_KEY: z.string().min(1).optional(),
  STRIPE_WEBHOOK_SECRET: z.string().min(1).optional(),
  STRIPE_MONTHLY_PRICE_ID: z.string().min(1).optional(),
  STRIPE_YEARLY_PRICE_ID: z.string().min(1).optional(),
  STRIPE_CONSISTENCY_COUPON_ID: z.string().min(1).optional(),
  EMAILJS_SERVICE_ID: z.string().min(1).optional(),
  EMAILJS_VERIFICATION_TEMPLATE_ID: z.string().min(1).optional(),
  EMAILJS_PUBLIC_KEY: z.string().min(1).optional(),
  EMAILJS_PRIVATE_KEY: z.string().min(1).optional(),
  EMAIL_VERIFICATION_TTL_HOURS: optionalNumber(24),
  EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS: optionalNumber(60),
  TRIAL_DURATION_DAYS: optionalNumber(7),
  ADHERENCE_NUTRITION_TOLERANCE_PERCENT: z.coerce.number().min(1).max(50).default(10),
  ADHERENCE_REQUIRED_PERCENT: z.coerce.number().min(1).max(100).default(80),
  ADHERENCE_MINIMUM_ELIGIBLE_DAYS: optionalNumber(14),
  CONSISTENCY_REWARD_PERCENT: z.coerce.number().min(1).max(50).default(10),
  CONSISTENCY_POLICY_VERSION: z.string().min(1).default("2026-01"),
  CRON_SECRET: z.string().min(24).optional(),
  AI_IMAGE_GENERATION_ENABLED: optionalBoolean,
  AI_IMAGE_MAX_GENERATIONS_PER_USER_PER_DAY: optionalNumber(8),
  AI_IMAGE_MAX_GENERATIONS_PER_DAY: optionalNumber(200),
  AI_IMAGE_MAX_CONCURRENT_JOBS: optionalNumber(2),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().positive().optional(),
  SMTP_USER: z.string().optional(),
  SMTP_PASSWORD: z.string().optional(),
  SMTP_FROM: z.string().optional(),
  DEV_ACCESS_ENABLED: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
});

export type ServerEnv = z.infer<typeof envSchema>;
let cached: ServerEnv | undefined;

export function getEnv(): ServerEnv {
  if (process.env.NODE_ENV === "production" && cached) return cached;
  const result = envSchema.safeParse(process.env);
  if (!result.success) {
    throw new Error(`Невалидна сървърна конфигурация: ${result.error.issues.map((issue) => issue.path.join(".")).join(", ")}`);
  }
  if (result.data.NODE_ENV === "production" && result.data.DEV_ACCESS_ENABLED) {
    throw new Error("DEV_ACCESS_ENABLED не може да бъде включено в production среда.");
  }
  if (result.data.NODE_ENV === "production") cached = result.data;
  return result.data;
}

export function requireEnv<K extends keyof ServerEnv>(key: K): NonNullable<ServerEnv[K]> {
  const value = getEnv()[key];
  if (value === undefined || value === "") {
    throw new Error(`Липсва задължителната променлива ${key}.`);
  }
  return value as NonNullable<ServerEnv[K]>;
}

export function resetEnvForTests() {
  if (process.env.NODE_ENV === "test") cached = undefined;
}
