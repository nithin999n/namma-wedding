import { Suspense } from "react";
import type { Metadata } from "next";
import { UserRoundIcon } from "lucide-react";
import { EmptyState, formatDate } from "@/components/account/bits";
import { AccountPageHeading } from "@/components/account/section-page";
import { ProfileForm } from "@/components/account/profile-form";
import { toFormValues } from "@/lib/profile-form-values";
import { requireMemberPage } from "@/server/auth/page-guard";
import { getMemberOverview } from "@/server/services/profile.service";

export const metadata: Metadata = { title: "Edit profile" };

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
