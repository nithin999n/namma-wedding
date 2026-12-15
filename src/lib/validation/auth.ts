import { z } from "zod";
import { mobileSchema } from "@/lib/phone";

/** Shared by the web forms and the API (and later the mobile app). */

export const GENDERS = ["MALE", "FEMALE"] as const;
export const PROFILE_CREATED_FOR = ["SELF", "SON", "DAUGHTER", "BROTHER", "SISTER", "RELATIVE", "FRIEND"] as const;

export const PROFILE_CREATED_FOR_LABELS: Record<(typeof PROFILE_CREATED_FOR)[number], string> = {
  SELF: "Myself",
  SON: "My son",
  DAUGHTER: "My daughter",
  BROTHER: "My brother",
  SISTER: "My sister",
  RELATIVE: "A relative",
  FRIEND: "A friend",
};

/** Legal minimum marriage age in India (Prohibition of Child Marriage Act, 2006). */
export const MIN_AGE: Record<(typeof GENDERS)[number], number> = { FEMALE: 18, MALE: 21 };
export const MAX_AGE = 80;

/** Whole years between a YYYY-MM-DD date of birth and today. */
export function ageFromDob(dob: string, today: Date = new Date()): number {
  const [y, m, d] = dob.split("-").map(Number) as [number, number, number];
  let age = today.getFullYear() - y;
  const month = today.getMonth() + 1;
  if (month < m || (month === m && today.getDate() < d)) age -= 1;
  return age;
}

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(191, "Email is too long")
  .pipe(z.email("Enter a valid email address"));

export const passwordSchema = z
  .string()
  .min(8, "Use at least 8 characters")
  .max(72, "Use at most 72 characters")
  .regex(/[A-Za-z]/, "Include at least one letter")
  .regex(/[0-9]/, "Include at least one number");

const nameSchema = (label: string) =>
  z
    .string()
    .trim()
    .min(1, `${label} is required`)
    .max(60, `${label} is too long`)
    .regex(/^[\p{L}][\p{L}\p{M} .'-]*$/u, `${label} can only contain letters, spaces, . ' and -`);

export const otpCodeSchema = z
  .string()
  .trim()
  .regex(/^\d{6}$/, "Enter the 6-digit code");

const dobSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Enter your date of birth")
  .refine((s) => {
    const d = new Date(`${s}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(s);
  }, "Enter a valid date");

export const registerSchema = z
  .object({
    firstName: nameSchema("First name"),
    lastName: nameSchema("Last name"),
    email: emailSchema,
    /** +91 mobile, one account per number. Never shown publicly; paid members only, per plan rules. */
    phone: mobileSchema,
    password: passwordSchema,
    gender: z.enum(GENDERS, "Select a gender"),
    dateOfBirth: dobSchema,
    profileCreatedFor: z.enum(PROFILE_CREATED_FOR, "Select who this profile is for"),
  })
  .superRefine((v, ctx) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v.dateOfBirth)) return;
    const age = ageFromDob(v.dateOfBirth);
    const min = MIN_AGE[v.gender];
    if (age < min) {
      ctx.addIssue({
        code: "custom",
        path: ["dateOfBirth"],
        message: `${v.gender === "FEMALE" ? "Brides" : "Grooms"} must be at least ${min} years old (Indian marriage law).`,
      });
    } else if (age > MAX_AGE) {
      ctx.addIssue({ code: "custom", path: ["dateOfBirth"], message: "Please check the date of birth." });
    }
  });

export const verifyEmailSchema = z.object({ email: emailSchema, code: otpCodeSchema });

export const emailOnlySchema = z.object({ email: emailSchema });

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Enter your password").max(72, "Password is too long"),
});

export const resetPasswordSchema = z.object({
  email: emailSchema,
  code: otpCodeSchema,
  password: passwordSchema,
});

export const logoutSchema = z.object({ allDevices: z.boolean().optional() }).optional();

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
