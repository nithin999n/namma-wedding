import { Suspense } from "react";
import type { Metadata } from "next";
import { UserRoundIcon } from "lucide-react";
import { EmptyState, formatDate } from "@/components/account/bits";
import { AccountPageHeading } from "@/components/account/section-page";
import { ProfileForm } from "@/components/account/profile-form";
import { toFormValues } from "@/lib/profile-form-values";
import { requireMemberPage } from "@/server/auth/page-guard";
import { getMemberOverview } from "@/server/services/profile.service";
import { listMyPhotos } from "@/server/services/photo.service";
import { PhotoManager } from "@/components/account/photo-manager";

export const metadata: Metadata = { title: "Edit profile" };

async function EditBody() {
  const auth = await requireMemberPage();
  const [o, photos] = await Promise.all([getMemberOverview(auth.id), listMyPhotos(auth.id).catch(() => null)]);
  if (!o || !photos) {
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
    <div className="space-y-6">
      <PhotoManager initial={photos} />
      <ProfileForm
        initial={toFormValues(p)}
        status={p.status}
        ready={o.completeness.ready}
        readOnly={{ gender: p.gender === "FEMALE" ? "Female" : "Male", dob: formatDate(p.dateOfBirth), profileCode: p.profileCode }}
      />
    </div>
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
