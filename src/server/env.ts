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
  /**
   * Encrypts the admins' authenticator secrets: 32 random bytes (64 hex characters or base64). Not required to start,
   * so a missing key never takes the public site down, but admins cannot log in without it.
   */
  TOTP_ENCRYPTION_KEY: optionalString,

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
  /** "manual_upi" and "cashfree" are reserved names: not built yet, so online payments stay closed with them. */
  PAYMENT_PROVIDER: z.enum(["mock", "payu", "paytm", "manual_upi", "cashfree"]).default("mock"),
  /**
   * Test gateways (the mock, or PayU with PAYU_MODE=test) give memberships away for free, so in production
   * they only work when this is "true" (for testing on the live server). Always allowed outside production.
   */
  ALLOW_MOCK_PAYMENTS: z.preprocess((v) => (typeof v === "string" ? v.trim().toLowerCase() === "true" : v), z.boolean().default(false)),
  // Testing only: lets a production build use the mock SMS provider (codes go to the server log). Never on the live site.
  ALLOW_MOCK_SMS: z.preprocess((v) => (typeof v === "string" ? v.trim().toLowerCase() === "true" : v), z.boolean().default(false)),

  /** PayU merchant key and salt (Dashboard → Developers → API keys). The salt never leaves the server. */
  PAYU_KEY: optionalString,
  PAYU_SALT: optionalString,
  /** "test" uses test.payu.in (no money moves); "live" uses secure.payu.in. */
  PAYU_MODE: z.enum(["test", "live"]).default("test"),

  /** Paytm merchant ID and merchant key (Paytm dashboard → Developers → API keys). The key never leaves the server. */
  PAYTM_MID: optionalString,
  PAYTM_MERCHANT_KEY: optionalString,
  /** Paytm "website" name: WEBSTAGING for test (staging) keys, DEFAULT for live keys. */
  PAYTM_WEBSITE: optionalString,
  /** "test" uses Paytm's staging servers (no money moves); "live" uses the production servers. */
  PAYTM_MODE: z.enum(["test", "live"]).default("test"),
  /**
   * Optional: another Paytm host than the default (staging https://securestage.paytmpayments.com, live
   * https://secure.paytmpayments.com), e.g. the older https://securegw-stage.paytm.in. Must be https on a Paytm
   * domain and match PAYTM_MODE (a "stage" host only in test mode).
   */
  PAYTM_HOST: optionalString,
  /**
   * Automated tests only: send Paytm test-mode API calls and the payment page to this host (the stand-in
   * gateway in tests/e2e/fake-paytm.mts) instead of Paytm's staging servers. Ignored in production and live mode.
   */
  PAYTM_TEST_HOST: optionalString,

  /**
   * Testing only: when set (e.g. "1"), every NEW order charges this many rupees instead of the plan price.
   * Receipts and the admin list mark such orders "Test price". Leave empty before real members pay.
   */
  TEST_PRICE_RUPEES: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    z.coerce.number().int().min(1).max(100_000).optional(),
  ),

  /**
   * SMS verification of mobile numbers. "false" until the DLT registration is approved: numbers are saved at
   * registration but not verified. "true": members verify their number with an SMS code after their email.
   */
  SMS_ENABLED: z.preprocess((v) => (typeof v === "string" ? v.trim().toLowerCase() === "true" : v), z.boolean().default(false)),
  /** "mock" prints codes to the server console (development); "msg91" sends real SMS. */
  SMS_PROVIDER: z.enum(["mock", "msg91"]).default("mock"),
  /** MSG91 → API → Auth key. Never leaves the server. */
  MSG91_AUTH_KEY: optionalString,
  /** MSG91 Flow template id (the template holds the DLT-approved text with the ##otp## variable). */
  MSG91_TEMPLATE_ID: optionalString,
  /** 6-letter DLT sender ID (header), e.g. NMWEDS. */
  MSG91_SENDER_ID: optionalString,
  /** DLT principal entity ID, and the DLT template ID of the OTP message (linked to the MSG91 template). */
  MSG91_DLT_ENTITY_ID: optionalString,
  MSG91_DLT_TEMPLATE_ID: optionalString,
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
