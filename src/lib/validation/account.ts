import { z } from "zod";
import { emailSchema, otpCodeSchema, passwordSchema } from "@/lib/validation/auth";

/** Account settings, messages and blocks: shared by the web forms and the API (and later the mobile app). */

export const EMAIL_SETTING_KEYS = [
  "emailInterestReceived",
  "emailInterestAccepted",
  "emailNewMessage",
  "emailProfileViewed",
  "emailMembership",
] as const;
export type EmailSettingKey = (typeof EMAIL_SETTING_KEYS)[number];
export type EmailSettings = Record<EmailSettingKey, boolean>;

export const EMAIL_SETTING_LABELS: Record<EmailSettingKey, { label: string; hint: string }> = {
  emailInterestReceived: { label: "Interest received", hint: "When a member sends you an interest." },
  emailInterestAccepted: { label: "Interest accepted", hint: "When a member accepts your interest." },
  emailNewMessage: { label: "New messages", hint: "At most one email per conversation every hour." },
  emailProfileViewed: { label: "Profile views", hint: "Paid members: when someone views your profile, at most once a day." },
  emailMembership: { label: "Membership reminders", hint: "7 days before your plan ends, and when it ends." },
};

export const emailSettingsSchema = z
  .object(Object.fromEntries(EMAIL_SETTING_KEYS.map((k) => [k, z.boolean().optional()])) as Record<EmailSettingKey, z.ZodOptional<z.ZodBoolean>>)
  .strict()
  .refine((v) => Object.values(v).some((x) => x !== undefined), "Nothing to change");

const currentPassword = z.string().min(1, "Enter your current password").max(72, "Use at most 72 characters");

export const changePasswordSchema = z
  .object({ currentPassword, newPassword: passwordSchema })
  .refine((v) => v.currentPassword !== v.newPassword, { path: ["newPassword"], message: "Choose a password different from your current one" });

export const emailChangeStartSchema = z.object({ newEmail: emailSchema, password: currentPassword });
export const emailChangeVerifySchema = z.object({ code: otpCodeSchema });

export const pauseProfileSchema = z.object({ paused: z.boolean() });

/** The member types DELETE to confirm, and their password. */
export const deleteAccountSchema = z.object({
  password: currentPassword,
  confirm: z.string().trim().refine((v) => v.toUpperCase() === "DELETE", "Type DELETE to confirm"),
});

// ─── Messages ────────────────────────────────────────────────

export const MESSAGE_MAX = 1000;

export const sendMessageSchema = z.object({
  body: z
    .string()
    .transform((v) => v.replace(/\r\n/g, "\n").trim())
    .pipe(z.string().min(1, "Write a message").max(MESSAGE_MAX, `Keep messages under ${MESSAGE_MAX} characters`)),
});

export const MESSAGE_REPORT_REASONS = ["ABUSIVE", "SCAM", "FAKE_PROFILE", "OTHER"] as const;

export const messageReportSchema = z
  .object({
    reason: z.enum(MESSAGE_REPORT_REASONS, "Choose a reason"),
    details: z.preprocess(
      (v) => (typeof v === "string" && v.trim() === "" ? null : typeof v === "string" ? v.trim() : v),
      z.string().max(1000, "Keep this under 1000 characters").nullable().default(null),
    ),
  })
  .superRefine((v, ctx) => {
    if (v.reason === "OTHER" && !v.details) ctx.addIssue({ code: "custom", path: ["details"], message: "Please tell us what is wrong" });
  });

export const profileCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^NW\d{4,8}$/, "Invalid profile ID");
