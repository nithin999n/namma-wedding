import { Suspense } from "react";
import { redirect } from "next/navigation";
import { ProfileSetup } from "@/components/setup/profile-setup";
import { firstIncompleteStep, isStepId } from "@/components/setup/steps";
import { toFormValues } from "@/lib/profile-form-values";
import { requireMemberPage } from "@/server/auth/page-guard";
import { getMyProfile } from "@/server/services/profile.service";

async function SetupBody({ searchParams }: { searchParams: PageProps<"/account/setup">["searchParams"] }) {
  const auth = await requireMemberPage();
  const profile = await getMyProfile(auth.id);
  if (!profile) redirect("/account");
  // Setup is for profiles that are not published yet; live (or hidden) profiles are edited from the profile page.
  if (profile.status !== "DRAFT") redirect("/account/profile");

  const values = toFormValues(profile);
  const requested = (await searchParams).step;
  const step = typeof requested === "string" && isStepId(requested) ? requested : firstIncompleteStep(values);

  return (
    <ProfileSetup
      initial={values}
      initialStep={step}
      person={{
        gender: profile.gender,
        dateOfBirth: profile.dateOfBirth.toISOString(),
        createdFor: profile.profileCreatedFor,
        profileCode: profile.profileCode,
      }}
    />
  );
}

export default function SetupPage(props: PageProps<"/account/setup">) {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-background" aria-hidden="true" />}>
      <SetupBody searchParams={props.searchParams} />
    </Suspense>
  );
}
