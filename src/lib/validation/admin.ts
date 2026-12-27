import { z } from "zod";
import { ADMIN_ROLES } from "@/lib/roles";
import { emailSchema, GENDERS } from "@/lib/validation/auth";

const blank = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const optional = <T extends z.ZodType>(schema: T) => z.preprocess(blank, schema.optional()).catch(undefined);
const page = z.preprocess(blank, z.coerce.number().int().min(1).max(10_000)).catch(1).default(1);
const date = optional(z.iso.date());

/** The tabs of /admin/users. "all" (every account that is not deleted) is the default. */
export const MEMBER_TABS = ["all", "today", "unverified", "incomplete", "live", "paid", "expired", "hidden", "disabled", "inactive", "deleted"] as const;
export type MemberTab = (typeof MEMBER_TABS)[number];
export const MEMBER_TAB_LABELS: Record<MemberTab, string> = {
  all: "All",
  today: "New today",
  unverified: "Email not verified",
  incomplete: "Profile incomplete",
  live: "Live",
  paid: "Paid",
  expired: "Expired",
  hidden: "Hidden",
  disabled: "Disabled",
  inactive: "Inactive 30+ days",
  deleted: "Deleted",
};

/** Disable a member's account: the reason is emailed to them. */
export const disableMemberSchema = z.object({
  reason: z.string().trim().min(3, "Please give a reason. The member sees it.").max(400, "Keep the reason under 400 characters"),
});

/** A private note by the team. */
export const adminNoteSchema = z.object({ body: z.string().trim().min(1, "Write a note first").max(2000, "Keep the note under 2,000 characters") });

/** /admin/photos */
export const PHOTO_TABS = ["all", "new", "reported", "removed"] as const;
export type PhotoTab = (typeof PHOTO_TABS)[number];
export const photoFilterSchema = z.object({ tab: z.enum(PHOTO_TABS).catch("all").default("all"), page });

/** /admin/users filters (also the CSV download). Search is by name, email, phone or profile ID; dates are IST days, inclusive. */
export const userSearchSchema = z.object({
  q: optional(z.string().trim().max(120)),
  tab: optional(z.enum(MEMBER_TABS)),
  city: optional(z.string().trim().max(80)),
  /** Members whose plan running now is this one. */
  plan: optional(z.string().trim().max(40)),
  status: optional(z.enum(["PENDING_VERIFICATION", "ACTIVE", "BLOCKED", "DELETED"])),
  gender: optional(z.enum(GENDERS)),
  /** "real" leaves out the seed's demo members; "demo" shows only those. */
  kind: optional(z.enum(["real", "demo"])),
  /** Registered between these dates. */
  from: date,
  to: date,
  page,
});
export type UserSearch = z.infer<typeof userSearchSchema>;

/** /admin/payments filters (also the CSV export). Dates are IST calendar days, inclusive. */
export const paymentFilterSchema = z.object({
  from: date,
  to: date,
  status: optional(z.enum(["CREATED", "PAID", "FAILED", "EXPIRED"])),
  provider: optional(z.enum(["mock", "payu", "paytm", "cashfree"])),
  /** "real" leaves out test-gateway payments; "test" shows only those. */
  mode: optional(z.enum(["real", "test"])),
  page,
});
export type PaymentFilter = z.infer<typeof paymentFilterSchema>;

/** /admin/payments memberships list. */
export const membershipFilterSchema = z.object({
  mstatus: optional(z.enum(["running", "ended"])),
  mpage: page,
});

export function parseQuery<S extends z.ZodType>(schema: S, params: URLSearchParams | Record<string, string | string[] | undefined>): z.infer<S> {
  const obj: Record<string, string | undefined> = {};
  if (params instanceof URLSearchParams) params.forEach((v, k) => (obj[k] = v));
  else for (const [k, v] of Object.entries(params)) obj[k] = Array.isArray(v) ? v[0] : v;
  return schema.parse(obj);
}

/** /admin/team — a new admin login. */
export const teamAddSchema = z.object({
  email: emailSchema,
  password: z.string().min(10, "Use at least 10 characters").max(72, "Use at most 72 characters"),
  role: z.enum(ADMIN_ROLES, "Select a role").default("ADMIN"),
});
export type TeamAddInput = z.infer<typeof teamAddSchema>;

export const teamUpdateSchema = z.object({ action: z.enum(["make_super", "make_admin", "disable", "enable", "reset_2fa"]) });
export type TeamAction = z.infer<typeof teamUpdateSchema>["action"];

/** Plans editor. Prices are entered in rupees (whole rupees; no "was ₹X" strike-through prices exist). */
export const planInputSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9_]{2,40}$/, "Use 2–40 capital letters, digits or _ (e.g. GOLD_PLUS)"),
  name: z.string().trim().min(2, "Name is required").max(60),
  description: z.preprocess(blank, z.string().trim().max(500).nullable().default(null)),
  priceRupees: z.coerce.number("Enter a price").int("Whole rupees only").min(1, "Price must be at least ₹1").max(500_000),
  durationDays: z.coerce.number("Enter the duration").int().min(1).max(3650),
  contactViewLimit: z.coerce.number("Enter the contact limit").int().min(0).max(100_000),
  /** One feature per line on the pricing card. */
  features: z.array(z.string().trim().min(1).max(200)).max(12).default([]),
  badge: z.preprocess(blank, z.string().trim().max(30).nullable().default(null)),
  unlimitedForAccepted: z.boolean().default(false),
  highlightProfile: z.boolean().default(false),
  letMatchesContact: z.boolean().default(false),
  privateBrowsing: z.boolean().default(false),
  isActive: z.boolean().default(true),
  sortOrder: z.coerce.number().int().min(0).max(1000).default(0),
});
export type PlanInput = z.infer<typeof planInputSchema>;
