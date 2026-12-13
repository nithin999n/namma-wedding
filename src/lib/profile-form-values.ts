import type { MyProfile } from "@/server/services/profile.service";
import { normalizeReligion, type MARITAL_STATUSES } from "@/lib/validation/profile";

type Marital = (typeof MARITAL_STATUSES)[number];

/** Form state: every input holds a string ("" = not filled in); the API turns them into numbers / nulls. */
export interface ProfileFormValues {
  firstName: string; lastName: string; heightCm: string; maritalStatus: string; motherTongue: string;
  religion: string; caste: string; subCaste: string; gothra: string;
  country: string; state: string; city: string;
  highestEducation: string; educationField: string; occupation: string; employer: string; annualIncome: string;
  fatherOccupation: string; motherOccupation: string; brothers: string; brothersMarried: string; sisters: string;
  sistersMarried: string; familyType: string; familyValues: string;
  diet: string; smoking: string; drinking: string;
  rashi: string; nakshatra: string; manglik: string; timeOfBirth: string; placeOfBirth: string;
  aboutMe: string; phone: string; photoVisibility: string;
  partner: {
    ageMin: string; ageMax: string; heightMinCm: string; heightMaxCm: string; maritalStatuses: Marital[];
    religions: string; castes: string; educations: string; locations: string; notes: string;
  };
}

const str = (v: string | number | null | undefined) => (v === null || v === undefined ? "" : String(v));

export function toFormValues(p: MyProfile): ProfileFormValues {
  return {
    firstName: p.firstName, lastName: p.lastName, heightCm: str(p.heightCm), maritalStatus: str(p.maritalStatus),
    motherTongue: p.motherTongue, religion: normalizeReligion(p.religion) ?? "", caste: str(p.caste), subCaste: str(p.subCaste), gothra: str(p.gothra),
    country: p.country, state: str(p.state), city: str(p.city),
    highestEducation: str(p.highestEducation), educationField: str(p.educationField), occupation: str(p.occupation),
    employer: str(p.employer), annualIncome: str(p.annualIncome),
    fatherOccupation: str(p.fatherOccupation), motherOccupation: str(p.motherOccupation), brothers: str(p.brothers),
    brothersMarried: str(p.brothersMarried), sisters: str(p.sisters), sistersMarried: str(p.sistersMarried),
    familyType: str(p.familyType), familyValues: str(p.familyValues),
    diet: str(p.diet), smoking: str(p.smoking), drinking: str(p.drinking),
    rashi: str(p.rashi), nakshatra: str(p.nakshatra), manglik: str(p.manglik), timeOfBirth: str(p.timeOfBirth),
    placeOfBirth: str(p.placeOfBirth), aboutMe: str(p.aboutMe), phone: str(p.user.phone), photoVisibility: p.photoVisibility,
    partner: {
      ageMin: str(p.partner.ageMin), ageMax: str(p.partner.ageMax), heightMinCm: str(p.partner.heightMinCm),
      heightMaxCm: str(p.partner.heightMaxCm), maritalStatuses: p.partner.maritalStatuses,
      religions: [...new Set(p.partner.religions.map((r) => normalizeReligion(r) ?? "Other"))].join(", "), castes: p.partner.castes.join(", "),
      educations: p.partner.educations.join(", "), locations: p.partner.locations.join(", "), notes: str(p.partner.notes),
    },
  };
}

/** 4′6″ … 7′0″ in whole inches, stored as centimetres. */
export const HEIGHTS = Array.from({ length: 31 }, (_, i) => {
  const inches = 54 + i;
  const cm = Math.round(inches * 2.54);
  return { cm, short: `${Math.floor(inches / 12)}′${inches % 12}″`, label: `${Math.floor(inches / 12)}′${inches % 12}″ (${cm} cm)` };
});

export const AGES = Array.from({ length: 53 }, (_, i) => 18 + i);

export const EDUCATION_SUGGESTIONS = [
  "B.E. / B.Tech", "M.E. / M.Tech", "MBBS", "MD / MS", "BDS", "B.Com", "M.Com", "CA", "B.Sc", "M.Sc", "BCA", "MCA",
  "BBA", "MBA", "B.A.", "M.A.", "LLB", "B.Pharm", "Diploma", "PhD", "PUC / 12th",
];
