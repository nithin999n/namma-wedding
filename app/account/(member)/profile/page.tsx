import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangleIcon, ClockIcon, PencilLineIcon, UserRoundIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Reveal, RevealGroup, RevealItem } from "@/components/site/reveal";
import { CompletenessRing } from "@/components/account/completeness-ring";
import { EmptyState, StatusBadge, formatDate } from "@/components/account/bits";
import { SubmitReviewButton } from "@/components/account/submit-review-button";
import { PROFILE_CREATED_FOR_LABELS } from "@/lib/validation/auth";
import { LABELS } from "@/lib/validation/profile";
import { ageFrom, cmToFeet } from "@/lib/profile-format";
import { requireMemberPage } from "@/server/auth/page-guard";
import { getMemberOverview, type MyProfile } from "@/server/services/profile.service";
import { listMyPhotos } from "@/server/services/photo.service";
import { PhotoManager } from "@/components/account/photo-manager";
import { OwnPhoto } from "@/components/account/own-photo";

export const metadata: Metadata = { title: "My profile" };

type Row = [label: string, value: string | number | null | undefined];


const join = (xs: readonly string[]) => (xs.length ? xs.join(", ") : null);
const range = (a: number | null, b: number | null, unit = "") =>
  a !== null && b !== null ? `${a}${unit} – ${b}${unit}` : a !== null ? `From ${a}${unit}` : b !== null ? `Up to ${b}${unit}` : null;

function sections(p: MyProfile): Array<{ id: string; title: string; rows: Row[]; optional?: boolean }> {
  return [
    {
      id: "basic",
      title: "Basic details",
      rows: [
        ["Full name", `${p.firstName} ${p.lastName}`],
        ["Profile created by", PROFILE_CREATED_FOR_LABELS[p.profileCreatedFor]],
        ["Gender", p.gender === "FEMALE" ? "Female" : "Male"],
        ["Age", `${ageFrom(p.dateOfBirth)} years (born ${formatDate(p.dateOfBirth)})`],
        ["Height", p.heightCm ? cmToFeet(p.heightCm) : null],
        ["Marital status", p.maritalStatus ? LABELS.maritalStatus[p.maritalStatus] : null],
        ["Mother tongue", p.motherTongue],
        ["Religion", p.religion],
        ["Caste / sub-caste", [p.caste, p.subCaste].filter(Boolean).join(" / ") || null],
        ["Gothra", p.gothra],
      ],
    },
    { id: "location", title: "Location", rows: [["City / district", p.city], ["State", p.state], ["Country", p.country]] },
    { id: "contact", title: "Contact", rows: [["Mobile number (paid members who unlock it)", p.user.phone]] },
    {
      id: "career",
      title: "Education & career",
      rows: [
        ["Highest education", p.highestEducation],
        ["Field of study", p.educationField],
        ["Occupation", p.occupation],
        ["Employer", p.employer],
        ["Annual income", p.annualIncome ? LABELS.annualIncome[p.annualIncome] : null],
      ],
    },
    {
      id: "family",
      title: "Family",
      rows: [
        ["Father's occupation", p.fatherOccupation],
        ["Mother's occupation", p.motherOccupation],
        ["Brothers", p.brothers !== null ? `${p.brothers}${p.brothersMarried ? ` (${p.brothersMarried} married)` : ""}` : null],
        ["Sisters", p.sisters !== null ? `${p.sisters}${p.sistersMarried ? ` (${p.sistersMarried} married)` : ""}` : null],
        ["Family type", p.familyType ? LABELS.familyType[p.familyType] : null],
        ["Family values", p.familyValues ? LABELS.familyValues[p.familyValues] : null],
      ],
    },
    {
      id: "lifestyle",
      title: "Lifestyle",
      rows: [
        ["Diet", p.diet ? LABELS.diet[p.diet] : null],
        ["Smoking", p.smoking ? LABELS.habit[p.smoking] : null],
        ["Drinking", p.drinking ? LABELS.habit[p.drinking] : null],
      ],
    },
    {
      id: "horoscope",
      title: "Horoscope",
      optional: true,
      rows: [
        ["Rashi", p.rashi],
        ["Nakshatra", p.nakshatra],
        ["Manglik", p.manglik ? LABELS.manglik[p.manglik] : null],
        ["Time of birth", p.timeOfBirth],
        ["Place of birth", p.placeOfBirth],
      ],
    },
    {
      id: "partner",
      title: "Partner preferences",
      rows: [
        ["Age", range(p.partner.ageMin, p.partner.ageMax, " yrs")],
        ["Height", range(p.partner.heightMinCm, p.partner.heightMaxCm, " cm")],
        ["Marital status", join(p.partner.maritalStatuses.map((m) => LABELS.maritalStatus[m]))],
        ["Religion", join(p.partner.religions)],
        ["Caste", join(p.partner.castes)],
        ["Education", join(p.partner.educations)],
        ["Location", join(p.partner.locations)],
        ["Anything else", p.partner.notes],
      ],
    },
  ];
}

async function ProfileView() {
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
  const canSubmit = (p.status === "DRAFT" || p.status === "REJECTED") && o.completeness.ready;

  return (
    <div className="space-y-6">
      <Reveal className="flex flex-col gap-6 rounded-3xl border bg-card p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
        <div className="flex items-center gap-5">
          <OwnPhoto photos={photos.photos} name={p.firstName} className="size-24 shrink-0 rounded-2xl" />
          <div className="space-y-2">
            <h1 className="text-4xl font-semibold">
              {p.firstName} {p.lastName}
            </h1>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-secondary px-3 py-1 text-xs font-semibold tracking-[0.12em] text-primary">
                {p.profileCode}
              </span>
              <StatusBadge status={p.status} />
              <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                <CompletenessRing percent={o.completeness.percent} size={28} tone="dark" compact hideLabel />
                {o.completeness.percent}% complete
              </span>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-3">
          {canSubmit ? <SubmitReviewButton /> : null}
          <Button asChild variant={canSubmit ? "outline" : "default"} className="h-11 rounded-full px-6">
            <Link href="/account/profile/edit">
              <PencilLineIcon className="size-4" aria-hidden="true" /> Edit profile
            </Link>
          </Button>
        </div>
      </Reveal>

      {p.status === "REJECTED" && p.rejectionReason ? (
        <div role="alert" className="flex gap-3 rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-900">
          <AlertTriangleIcon className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
          <div>
            <p className="font-semibold">Our team asked for a few changes</p>
            <p className="mt-1 leading-relaxed">{p.rejectionReason}</p>
            <p className="mt-2 text-red-900/80">Update your profile, then submit it for review again.</p>
          </div>
        </div>
      ) : null}
      {p.status === "PENDING_REVIEW" ? (
        <div role="status" className="flex gap-3 rounded-2xl border border-gold/50 bg-gold/10 p-5 text-sm">
          <ClockIcon className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
          <p className="leading-relaxed">
            <span className="font-semibold">Your profile is being reviewed.</span> It will appear in search as soon as our
            team approves it. You can still make changes.
          </p>
        </div>
      ) : null}
      {(p.status === "DRAFT" || p.status === "REJECTED") && !o.completeness.ready ? (
        <div role="status" className="rounded-2xl border bg-secondary/60 p-5 text-sm leading-relaxed">
          <span className="font-semibold">Almost there.</span> Complete the sections marked{" "}
          <span className="text-muted-foreground italic">Not added yet</span> below, then submit your profile for review.
        </div>
      ) : null}

      <PhotoManager initial={photos} />

      <section aria-labelledby="about-title" className="rounded-2xl border bg-card p-6 sm:p-8">
        <h2 id="about-title" className="text-2xl font-semibold">About me</h2>
        <p className="mt-3 text-sm leading-relaxed whitespace-pre-line text-foreground/85">
          {p.aboutMe ?? <span className="text-muted-foreground italic">Not added yet. A few warm lines about yourself and your family make a big difference.</span>}
        </p>
      </section>

      <RevealGroup className="grid gap-6 lg:grid-cols-2">
        {sections(p).map((s) => (
          <RevealItem key={s.id} className="rounded-2xl border bg-card p-6 sm:p-8">
            <section id={s.id} aria-labelledby={`${s.id}-title`}>
              <div className="flex items-baseline justify-between gap-3">
                <h2 id={`${s.id}-title`} className="text-2xl font-semibold">
                  {s.title}
                </h2>
                {s.optional ? <span className="text-xs text-muted-foreground">Optional</span> : null}
              </div>
              <dl className="mt-4 divide-y text-sm">
                {s.rows.map(([label, value]) => (
                  <div key={label} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-4 py-2.5">
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd className={value === null || value === undefined || value === "" ? "text-muted-foreground/70 italic" : "font-medium"}>
                      {value === null || value === undefined || value === "" ? "Not added yet" : value}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          </RevealItem>
        ))}
      </RevealGroup>

      <p className="text-center text-xs text-muted-foreground">
        Joined {formatDate(p.createdAt)} · To change your gender or date of birth, please{" "}
        <Link href="/contact" className="text-primary underline underline-offset-2">contact support</Link>.
      </p>
    </div>
  );
}

export default function MyProfilePage() {
  return (
    <Suspense fallback={<div className="h-[36rem] animate-pulse rounded-3xl bg-muted" aria-hidden="true" />}>
      <ProfileView />
    </Suspense>
  );
}
