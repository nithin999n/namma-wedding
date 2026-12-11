import { Suspense } from "react";
import type { Metadata } from "next";
import { UserRoundIcon } from "lucide-react";
import { EmptyState, formatDate } from "@/components/account/bits";
import { AccountPageHeading } from "@/components/account/section-page";
import { ProfileForm, type ProfileFormValues } from "@/components/account/profile-form";
import { requireMemberPage } from "@/server/auth/page-guard";
import { getMemberOverview, type MyProfile } from "@/server/services/profile.service";

export const metadata: Metadata = { title: "Edit profile" };

const str = (v: string | number | null | undefined) => (v === null || v === undefined ? "" : String(v));

function toFormValues(p: MyProfile): ProfileFormValues {
  return {
    firstName: p.firstName, lastName: p.lastName, heightCm: str(p.heightCm), maritalStatus: str(p.maritalStatus),
    motherTongue: p.motherTongue, religion: str(p.religion), caste: str(p.caste), subCaste: str(p.subCaste), gothra: str(p.gothra),
    country: p.country, state: str(p.state), city: str(p.city),
    highestEducation: str(p.highestEducation), educationField: str(p.educationField), occupation: str(p.occupation),
    employer: str(p.employer), annualIncome: str(p.annualIncome),
    fatherOccupation: str(p.fatherOccupation), motherOccupation: str(p.motherOccupation), brothers: str(p.brothers),
    brothersMarried: str(p.brothersMarried), sisters: str(p.sisters), sistersMarried: str(p.sistersMarried),
    familyType: str(p.familyType), familyValues: str(p.familyValues),
    diet: str(p.diet), smoking: str(p.smoking), drinking: str(p.drinking),
    rashi: str(p.rashi), nakshatra: str(p.nakshatra), manglik: str(p.manglik), timeOfBirth: str(p.timeOfBirth),
    placeOfBirth: str(p.placeOfBirth), aboutMe: str(p.aboutMe), photoVisibility: p.photoVisibility,
    partner: {
      ageMin: str(p.partner.ageMin), ageMax: str(p.partner.ageMax), heightMinCm: str(p.partner.heightMinCm),
      heightMaxCm: str(p.partner.heightMaxCm), maritalStatuses: p.partner.maritalStatuses,
      religions: p.partner.religions.join(", "), castes: p.partner.castes.join(", "),
      educations: p.partner.educations.join(", "), locations: p.partner.locations.join(", "), notes: str(p.partner.notes),
    },
  };
}

async function EditBody() {
  const auth = await requireMemberPage();
  const o = await getMemberOverview(auth.id);
  if (!o) {
    return (
      <EmptyState
        icon={UserRoundIcon}
        title="We could not find your profile"
        text="Please contact our support team and we will set it up for you."
        action={{ href: "/contact", label: "Contact support" }}
      />
    );
  }
  const p = o.profile;
  return (
    <ProfileForm
      initial={toFormValues(p)}
      status={p.status}
      ready={o.completeness.ready}
      readOnly={{ gender: p.gender === "FEMALE" ? "Female" : "Male", dob: formatDate(p.dateOfBirth), profileCode: p.profileCode }}
    />
  );
}

export default function EditProfilePage() {
  return (
    <>
      <AccountPageHeading
        eyebrow="Edit profile"
        title="Tell families about yourself"
        intro="Fill in each section and save. Contact details, full name, family and horoscope details are shown only to paid members."
      />
      <Suspense fallback={<div className="h-[40rem] animate-pulse rounded-2xl bg-muted" aria-hidden="true" />}>
        <EditBody />
      </Suspense>
    </>
  );
}
