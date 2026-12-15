import { z } from "zod";
import { contactInfoMessage, findContactInfo } from "@/lib/contact-filter";

/** Profile fields a member can edit (web form, API and, later, the mobile app). */

export const MARITAL_STATUSES = ["NEVER_MARRIED", "DIVORCED", "WIDOWED", "AWAITING_DIVORCE", "ANNULLED"] as const;
export const INCOME_RANGES = [
  "NO_INCOME", "UPTO_3L", "L3_TO_5L", "L5_TO_10L", "L10_TO_15L", "L15_TO_25L", "L25_TO_50L", "L50_TO_1CR", "ABOVE_1CR", "NOT_DISCLOSED",
] as const;
export const FAMILY_TYPES = ["JOINT", "NUCLEAR", "OTHER"] as const;
export const FAMILY_VALUES = ["TRADITIONAL", "MODERATE", "LIBERAL"] as const;
export const DIETS = ["VEGETARIAN", "EGGETARIAN", "NON_VEGETARIAN", "VEGAN", "JAIN"] as const;
export const HABITS = ["NO", "OCCASIONALLY", "YES"] as const;
export const MANGLIK = ["YES", "NO", "PARTIAL", "DONT_KNOW"] as const;
export const PHOTO_VISIBILITY = ["ALL_MEMBERS", "PAID_MEMBERS"] as const;

export const LABELS = {
  maritalStatus: {
    NEVER_MARRIED: "Never married", DIVORCED: "Divorced", WIDOWED: "Widowed",
    AWAITING_DIVORCE: "Awaiting divorce", ANNULLED: "Annulled",
  },
  annualIncome: {
    NO_INCOME: "No income", UPTO_3L: "Up to ₹3 lakh", L3_TO_5L: "₹3–5 lakh", L5_TO_10L: "₹5–10 lakh",
    L10_TO_15L: "₹10–15 lakh", L15_TO_25L: "₹15–25 lakh", L25_TO_50L: "₹25–50 lakh", L50_TO_1CR: "₹50 lakh – 1 crore",
    ABOVE_1CR: "Above ₹1 crore", NOT_DISCLOSED: "Prefer not to say",
  },
  familyType: { JOINT: "Joint family", NUCLEAR: "Nuclear family", OTHER: "Other" },
  familyValues: { TRADITIONAL: "Traditional", MODERATE: "Moderate", LIBERAL: "Liberal" },
  diet: { VEGETARIAN: "Vegetarian", EGGETARIAN: "Eggetarian", NON_VEGETARIAN: "Non-vegetarian", VEGAN: "Vegan", JAIN: "Jain" },
  habit: { NO: "No", OCCASIONALLY: "Occasionally", YES: "Yes" },
  manglik: { YES: "Yes", NO: "No", PARTIAL: "Partial (anshik)", DONT_KNOW: "Don't know" },
  photoVisibility: { ALL_MEMBERS: "All logged-in members", PAID_MEMBERS: "Paid members only" },
} as const;

/** Karnataka districts first (as the spec asks), then the other states. */
export const KARNATAKA_DISTRICTS = [
  "Bagalkot", "Ballari", "Belagavi", "Bengaluru Rural", "Bengaluru South (Ramanagara)", "Bengaluru Urban", "Bidar",
  "Chamarajanagar", "Chikkaballapur", "Chikkamagaluru", "Chitradurga", "Dakshina Kannada", "Davanagere", "Dharwad",
  "Gadag", "Hassan", "Haveri", "Kalaburagi", "Kodagu", "Kolar", "Koppal", "Mandya", "Mysuru", "Raichur", "Shivamogga",
  "Tumakuru", "Udupi", "Uttara Kannada", "Vijayanagara", "Vijayapura", "Yadgir",
] as const;

export const STATES = [
  "Karnataka", "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chhattisgarh", "Delhi", "Goa", "Gujarat",
  "Haryana", "Himachal Pradesh", "Jammu and Kashmir", "Jharkhand", "Kerala", "Ladakh", "Madhya Pradesh",
  "Maharashtra", "Manipur", "Meghalaya", "Mizoram", "Nagaland", "Odisha", "Puducherry", "Punjab", "Rajasthan",
  "Sikkim", "Tamil Nadu", "Telangana", "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal",
  "Andaman and Nicobar Islands", "Chandigarh", "Dadra and Nagar Haveli and Daman and Diu", "Lakshadweep",
  "Outside India",
] as const;

export const MOTHER_TONGUES = [
  "Kannada", "Tulu", "Konkani", "Kodava", "Beary", "Telugu", "Marathi", "Tamil", "Malayalam", "Hindi", "Urdu", "Other",
] as const;

/**
 * The only religion choices on the site: home-page search card, profile wizard, profile form, partner preferences
 * and (later) member search all read this list, so they always match.
 */
export const RELIGIONS = ["Hindu", "Muslim", "Christian", "Other"] as const;
export type Religion = (typeof RELIGIONS)[number];

/** Maps any stored value onto RELIGIONS: older answers such as "Jain" or "Sikh" become "Other". Blank → null. */
export function normalizeReligion(value: unknown): Religion | null {
  if (typeof value !== "string" || value.trim() === "") return null;
  const v = value.trim().toLowerCase();
  return RELIGIONS.find((r) => r.toLowerCase() === v) ?? "Other";
}

export const RASHIS = [
  "Mesha", "Vrishabha", "Mithuna", "Karka", "Simha", "Kanya", "Tula", "Vrishchika", "Dhanu", "Makara", "Kumbha", "Meena",
] as const;

export const NAKSHATRAS = [
  "Ashwini", "Bharani", "Krittika", "Rohini", "Mrigashira", "Ardra", "Punarvasu", "Pushya", "Ashlesha", "Magha",
  "Purva Phalguni", "Uttara Phalguni", "Hasta", "Chitra", "Swati", "Vishakha", "Anuradha", "Jyeshtha", "Mula",
  "Purva Ashadha", "Uttara Ashadha", "Shravana", "Dhanishta", "Shatabhisha", "Purva Bhadrapada", "Uttara Bhadrapada",
  "Revati",
] as const;

/**
 * Indian mobile number: 10 digits starting with 6–9, typed with or without +91 / 0 and spaces.
 * Returns it as "+91 98765 43210", or null if it is not a valid mobile number.
 */
export function normalizeIndianMobile(value: string): string | null {
  let digits = value.replace(/[^\d]/g, "");
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  if (!/^[6-9]\d{9}$/.test(digits)) return null;
  return `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`;
}

// ── Schema ─────────────────────────────────────────────────────────

/** Empty form values ("" / null) mean "not filled in". */
const blankToNull = (v: unknown) => (v === "" || v === undefined ? null : v);

const text = (max: number) =>
  z.preprocess(
    (v) => (typeof v === "string" ? (v.trim() === "" ? null : v.trim()) : blankToNull(v)),
    z.string().max(max, `Keep this under ${max} characters`).nullable(),
  );

const choice = <T extends readonly [string, ...string[]]>(values: T) =>
  z.preprocess(blankToNull, z.enum(values, { message: "Choose an option from the list" }).nullable());

const int = (min: number, max: number, label: string) =>
  z.preprocess(
    (v) => (v === "" || v === null || v === undefined ? null : Number(v)),
    z
      .number({ message: `${label} must be a number` })
      .int(`${label} must be a whole number`)
      .min(min, `${label} must be at least ${min}`)
      .max(max, `${label} must be at most ${max}`)
      .nullable(),
  );

/** Comma-separated text ("Hindu, Other") or an array → trimmed, de-duplicated list (max 20). */
const list = z.preprocess(
  (v) => {
    const raw = Array.isArray(v) ? v : typeof v === "string" ? v.split(",") : [];
    const items = raw.map((s) => String(s).trim()).filter(Boolean);
    return [...new Set(items)].slice(0, 20);
  },
  z.array(z.string().max(80)),
);

/** Free-text fields checked for phone numbers, emails and links (contact details are shared only through the site). */
const FREE_TEXT_FIELDS = [
  "firstName", "lastName", "caste", "subCaste", "gothra", "city", "country", "highestEducation", "educationField",
  "occupation", "employer", "fatherOccupation", "motherOccupation", "placeOfBirth", "aboutMe",
] as const;
const PARTNER_TEXT_FIELDS = ["notes", "castes", "educations", "locations"] as const;

export const profileUpdateSchema = z
  .object({
    firstName: z.string().trim().min(1, "Enter a first name").max(60),
    lastName: z.string().trim().min(1, "Enter a last name").max(60),
    heightCm: int(120, 230, "Height"),
    maritalStatus: choice(MARITAL_STATUSES),
    motherTongue: z.string().trim().min(1, "Choose a mother tongue").max(40),
    religion: z.preprocess(normalizeReligion, z.enum(RELIGIONS).nullable()),
    caste: text(80),
    subCaste: text(80),
    gothra: text(80),

    country: z.string().trim().min(1).max(60).default("India"),
    state: text(60),
    city: text(80),

    highestEducation: text(80),
    educationField: text(80),
    occupation: text(80),
    employer: text(120),
    annualIncome: choice(INCOME_RANGES),

    fatherOccupation: text(80),
    motherOccupation: text(80),
    brothers: int(0, 20, "Brothers"),
    brothersMarried: int(0, 20, "Married brothers"),
    sisters: int(0, 20, "Sisters"),
    sistersMarried: int(0, 20, "Married sisters"),
    familyType: choice(FAMILY_TYPES),
    familyValues: choice(FAMILY_VALUES),

    diet: choice(DIETS),
    smoking: choice(HABITS),
    drinking: choice(HABITS),

    rashi: text(40),
    nakshatra: text(40),
    manglik: choice(MANGLIK),
    timeOfBirth: z.preprocess(
      blankToNull,
      z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM, e.g. 06:45").nullable(),
    ),
    placeOfBirth: text(80),

    aboutMe: text(2000),
    /** Shown only to paid members who unlock contact details. Missing = unchanged; "" = remove. */
    phone: z
      .preprocess((v) => (typeof v === "string" && v.trim() === "" ? null : v), z.string().max(20).nullable().optional())
      .refine((v) => v == null || normalizeIndianMobile(v) !== null, "Enter a 10-digit Indian mobile number")
      .transform((v) => (v == null ? v : normalizeIndianMobile(v))),
    /** Missing = unchanged. The setup wizard sends it; afterwards it is changed from the Photos section. */
    photoVisibility: z.enum(PHOTO_VISIBILITY).optional(),

    partner: z.object({
      ageMin: int(18, 80, "Minimum age"),
      ageMax: int(18, 80, "Maximum age"),
      heightMinCm: int(120, 230, "Minimum height"),
      heightMaxCm: int(120, 230, "Maximum height"),
      maritalStatuses: z.array(z.enum(MARITAL_STATUSES)).max(MARITAL_STATUSES.length).default([]),
      religions: list.transform((items) => [...new Set(items.map((r) => normalizeReligion(r) ?? "Other"))]),
      castes: list,
      educations: list,
      locations: list,
      notes: text(1000),
    }),
  })
  .superRefine((v, ctx) => {
    const noContactInfo = (value: string | readonly string[] | null, path: Array<string | number>) => {
      const kinds = findContactInfo(Array.isArray(value) ? value.join(", ") : (value as string | null));
      if (kinds.length) ctx.addIssue({ code: "custom", path, message: contactInfoMessage(kinds) });
    };
    for (const f of FREE_TEXT_FIELDS) noContactInfo(v[f], [f]);
    for (const f of PARTNER_TEXT_FIELDS) noContactInfo(v.partner[f], ["partner", f]);

    const pairs: Array<[number | null, number | null, string]> = [
      [v.brothersMarried, v.brothers, "brothersMarried"],
      [v.sistersMarried, v.sisters, "sistersMarried"],
    ];
    for (const [married, total, path] of pairs) {
      if (married !== null && total !== null && married > total) {
        ctx.addIssue({ code: "custom", path: [path], message: "Cannot be more than the total" });
      }
    }
    const p = v.partner;
    if (p.ageMin !== null && p.ageMax !== null && p.ageMin > p.ageMax) {
      ctx.addIssue({ code: "custom", path: ["partner", "ageMax"], message: "Must be at least the minimum age" });
    }
    if (p.heightMinCm !== null && p.heightMaxCm !== null && p.heightMinCm > p.heightMaxCm) {
      ctx.addIssue({ code: "custom", path: ["partner", "heightMaxCm"], message: "Must be at least the minimum height" });
    }
  });

export type ProfileUpdateInput = z.input<typeof profileUpdateSchema>;
export type ProfileUpdate = z.output<typeof profileUpdateSchema>;

/** Minimum "about me" length before a profile can be published. */
export const ABOUT_ME_MIN = 50;
