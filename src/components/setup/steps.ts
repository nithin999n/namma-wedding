import {
  BriefcaseIcon,
  ClipboardCheckIcon,
  HeartIcon,
  HomeIcon,
  MapPinIcon,
  MessageSquareQuoteIcon,
  SparklesIcon,
  SunMoonIcon,
  UserRoundIcon,
  type LucideIcon,
} from "lucide-react";
import { ABOUT_ME_MIN, LABELS } from "@/lib/validation/profile";
import type { ProfileFormValues } from "@/lib/profile-form-values";
import { contactInfoMessage, findContactInfo } from "@/lib/contact-filter";

export type StepId =
  | "basic"
  | "location"
  | "career"
  | "family"
  | "lifestyle"
  | "horoscope"
  | "about"
  | "partner"
  | "review";

export interface StepDef {
  id: StepId;
  /** Short name for the progress bar and the review screen. */
  name: string;
  title: string;
  intro: string;
  icon: LucideIcon;
  optional?: boolean;
}

export const STEPS: readonly StepDef[] = [
  { id: "basic", name: "About you", title: "Let's start with the basics", intro: "These help families find the right match.", icon: UserRoundIcon },
  { id: "location", name: "Location", title: "Where do you live?", intro: "Families often search close to home first.", icon: MapPinIcon },
  { id: "career", name: "Education & work", title: "Education and work", intro: "Just the main details. You can add more later.", icon: BriefcaseIcon },
  { id: "family", name: "Family", title: "Tell us about your family", intro: "Family details are shown only to paid members.", icon: HomeIcon },
  { id: "lifestyle", name: "Lifestyle", title: "Your lifestyle", intro: "Three quick taps.", icon: SparklesIcon },
  { id: "horoscope", name: "Horoscope", title: "Horoscope details", intro: "Optional. Skip this if you don't follow horoscopes. Shown only to paid members.", icon: SunMoonIcon, optional: true },
  { id: "about", name: "About me", title: "A few words about you", intro: "This is the first thing families read.", icon: MessageSquareQuoteIcon },
  { id: "partner", name: "Partner", title: "Who are you looking for?", intro: "We use this to suggest matches. Leave anything blank to mean \"any\".", icon: HeartIcon },
  { id: "review", name: "Review", title: "Check and publish", intro: "Look over your details, then publish your profile. It goes live straight away.", icon: ClipboardCheckIcon },
];

export const stepIndex = (id: StepId) => STEPS.findIndex((s) => s.id === id);

export const isStepId = (v: string | null | undefined): v is StepId => STEPS.some((s) => s.id === v);

type Errors = Record<string, string>;

type TextField = Exclude<keyof ProfileFormValues, "partner">;
/** Free-text fields per step that must not contain contact details (the server checks them all again). */
const STEP_TEXT: Partial<Record<StepId, TextField[]>> = {
  basic: ["caste", "subCaste", "gothra"],
  location: ["city", "country"],
  career: ["highestEducation", "educationField", "occupation", "employer"],
  family: ["fatherOccupation", "motherOccupation"],
  horoscope: ["placeOfBirth"],
  about: ["aboutMe"],
};

/** Required fields per step: the same rules the server uses before a profile can be published. */
export function stepErrors(id: StepId, v: ProfileFormValues): Errors {
  const e: Errors = {};
  const need = (key: string, value: string, message: string) => {
    if (!value.trim()) e[key] = message;
  };
  switch (id) {
    case "basic":
      need("heightCm", v.heightCm, "Choose your height");
      need("maritalStatus", v.maritalStatus, "Choose one");
      need("religion", v.religion, "Choose your religion");
      need("motherTongue", v.motherTongue, "Choose your mother tongue");
      break;
    case "location":
      need("state", v.state, "Choose your state");
      need("city", v.city, v.state === "Karnataka" ? "Choose your district" : "Enter your city");
      if (v.state === "Outside India") need("country", v.country === "India" ? "" : v.country, "Enter your country");
      break;
    case "career":
      need("highestEducation", v.highestEducation, "Enter your highest education");
      need("occupation", v.occupation, "Enter your occupation");
      need("annualIncome", v.annualIncome, "Choose one (you can pick \"Prefer not to say\")");
      break;
    case "family":
      need("fatherOccupation", v.fatherOccupation, "Enter your father's occupation");
      need("motherOccupation", v.motherOccupation, "Enter your mother's occupation");
      need("familyType", v.familyType, "Choose one");
      break;
    case "lifestyle":
      need("diet", v.diet, "Choose one");
      need("smoking", v.smoking, "Choose one");
      need("drinking", v.drinking, "Choose one");
      break;
    case "about":
      if (v.aboutMe.trim().length < ABOUT_ME_MIN) {
        e.aboutMe = `Please write at least ${ABOUT_ME_MIN} characters (${v.aboutMe.trim().length} so far)`;
      }
      break;
    case "partner":
      need("partner.ageMin", v.partner.ageMin, "Choose an age");
      need("partner.ageMax", v.partner.ageMax, "Choose an age");
      if (v.partner.ageMin && v.partner.ageMax && Number(v.partner.ageMin) > Number(v.partner.ageMax)) {
        e["partner.ageMax"] = "Must be at least the 'from' age";
      }
      break;
    default:
      break;
  }
  for (const key of STEP_TEXT[id] ?? []) {
    const kinds = findContactInfo(String(v[key] ?? ""));
    if (kinds.length && !e[key]) e[key] = contactInfoMessage(kinds);
  }
  if (id === "partner") {
    for (const key of ["notes", "castes", "educations", "locations"] as const) {
      const kinds = findContactInfo(v.partner[key]);
      if (kinds.length) e[`partner.${key}`] = contactInfoMessage(kinds);
    }
  }
  return e;
}

/** Which step a field (as named in API errors) belongs to. */
export function stepForField(field: string): StepId {
  if (field.startsWith("partner")) return "partner";
  const map: Record<string, StepId> = {
    heightCm: "basic", maritalStatus: "basic", motherTongue: "basic", religion: "basic", caste: "basic", subCaste: "basic", gothra: "basic",
    firstName: "basic", lastName: "basic",
    country: "location", state: "location", city: "location",
    highestEducation: "career", educationField: "career", occupation: "career", employer: "career", annualIncome: "career",
    fatherOccupation: "family", motherOccupation: "family", brothers: "family", brothersMarried: "family", sisters: "family",
    sistersMarried: "family", familyType: "family", familyValues: "family",
    diet: "lifestyle", smoking: "lifestyle", drinking: "lifestyle",
    rashi: "horoscope", nakshatra: "horoscope", manglik: "horoscope", timeOfBirth: "horoscope", placeOfBirth: "horoscope",
    aboutMe: "about", phone: "about", photoVisibility: "about",
  };
  return map[field] ?? "basic";
}

/** Where to resume: the first step with something missing, otherwise the review screen. */
export function firstIncompleteStep(v: ProfileFormValues): StepId {
  for (const s of STEPS) {
    if (s.id === "review" || s.optional) continue;
    if (Object.keys(stepErrors(s.id, v)).length > 0) return s.id;
  }
  return "review";
}

const RELATION_WORD: Record<string, string> = {
  SON: "son", DAUGHTER: "daughter", BROTHER: "brother", SISTER: "sister", RELATIVE: "relative", FRIEND: "friend",
};

/** Who the profile is about, for consent wording ("my son", "my relative"…). Null when it is for oneself. */
export function relationWord(createdFor: string): string | null {
  return createdFor === "SELF" ? null : (RELATION_WORD[createdFor] ?? "relative");
}

const clean = (s: string) => s.trim().replace(/[.\s]+$/, "");

/** "a software engineer" / "an engineer"; phrases such as "Business" read fine without an article. */
function withArticle(occupation: string): string {
  const s = clean(occupation);
  const lower = s.charAt(0).toLowerCase() + s.slice(1);
  if (/^(business|self|farm|not working|government|private|homemaker|retired)/i.test(s)) return `in ${lower.toLowerCase()}`;
  return `as ${/^[aeiou]/i.test(s) ? "an" : "a"} ${lower}`;
}

/**
 * A starter "about me" written from the details already given. The member edits it;
 * it is only a way past the blank page.
 */
export function draftAboutMe(v: ProfileFormValues, createdFor: string, gender: "MALE" | "FEMALE"): string {
  const self = createdFor === "SELF";
  const they = gender === "FEMALE" ? "She" : "He";
  const work = v.occupation.trim() ? ` working ${withArticle(v.occupation)}` : "";
  const place = v.city.trim() ? ` in ${clean(v.city)}` : "";
  const parts: string[] = [];

  if (self) {
    parts.push(work || place ? `I am ${v.firstName},${work}${place}.` : `I am ${v.firstName}.`);
    if (v.highestEducation.trim()) parts.push(`I have completed ${clean(v.highestEducation)}.`);
  } else {
    const rel = relationWord(createdFor) ?? "relative";
    parts.push(
      work || place
        ? `This profile is for my ${rel} ${v.firstName}, who is${work ? work : " living"}${place}.`
        : `This profile is for my ${rel} ${v.firstName}.`,
    );
    if (v.highestEducation.trim()) parts.push(`${they} has completed ${clean(v.highestEducation)}.`);
  }

  if (v.familyType || v.familyValues) {
    const values = v.familyValues ? `${LABELS.familyValues[v.familyValues as keyof typeof LABELS.familyValues].toLowerCase()} ` : "";
    const type = v.familyType === "JOINT" ? "joint family" : v.familyType === "NUCLEAR" ? "nuclear family" : "family";
    parts.push(`${self ? "I come from" : "We are"} a ${values}${type}.`);
  }

  parts.push(
    self
      ? "I value honesty, respect for elders and a happy family life, and I am looking for a partner who shares these values."
      : `${they} values honesty, respect for elders and a happy family life, and we are looking for a partner who shares these values.`,
  );
  return parts.join(" ");
}
