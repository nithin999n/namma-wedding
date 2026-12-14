import { z } from "zod";

/** Treat `KEY=` (empty) in .env the same as an unset variable. */
const optionalString = z.preprocess(
  (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
  z.string().optional(),
);

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  JWT_SECRET: z.string().min(32, "JWT_SECRET must be at least 32 characters"),
  APP_URL: z.url().default("http://localhost:3000"),

  SMTP_HOST: optionalString,
  SMTP_PORT: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    z.coerce.number().int().positive().optional(),
  ),
  SMTP_USER: optionalString,
  /** Gmail shows app passwords in groups ("abcd efgh ijkl mnop"); spaces are removed. */
  SMTP_PASS: z.preprocess(
    (v) => (typeof v === "string" ? v.replace(/\s+/g, "") || undefined : v),
    z.string().optional(),
  ),
  MAIL_FROM: z.string().default("Nammawedding <nammawedding.help@gmail.com>"),

  STORAGE_DRIVER: z.enum(["local", "s3"]).default("local"),
  /** Folder for uploaded photos with the local driver. Production: /var/lib/nammawedding/uploads (outside the code). */
  UPLOAD_DIR: z.string().min(1).default("./storage/uploads"),
  PAYMENT_PROVIDER: z.enum(["mock", "payu", "cashfree"]).default("mock"),
  /**
   * Test gateways (the mock, or PayU with PAYU_MODE=test) give memberships away for free, so in production
   * they only work when this is "true" (for testing on the live server). Always allowed outside production.
   */
  ALLOW_MOCK_PAYMENTS: z.preprocess((v) => (typeof v === "string" ? v.trim().toLowerCase() === "true" : v), z.boolean().default(false)),

  /** PayU merchant key and salt (Dashboard → Developers → API keys). The salt never leaves the server. */
  PAYU_KEY: optionalString,
  PAYU_SALT: optionalString,
  /** "test" uses test.payu.in (no money moves); "live" uses secure.payu.in. */
  PAYU_MODE: z.enum(["test", "live"]).default("test"),
});

export type Env = z.infer<typeof envSchema>;

let cached: Env | undefined;

/**
 * Validated server environment. Parsed lazily (first use) so `next build`
 * does not fail on machines that only provide env vars at runtime.
 */
export function env(): Env {
  if (cached) return cached;
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    // Only variable names and rule messages are printed — never values.
    const problems = parsed.error.issues
      .map((i) => `  - ${i.path.join(".")}: ${i.message}`)
      .join("\n");
    throw new Error(`Invalid environment configuration:\n${problems}`);
  }
  cached = parsed.data;
  return cached;
}

export const isProduction = () => env().NODE_ENV === "production";
