import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { notFound, redirect } from "next/navigation";
import { ArrowLeftIcon, LockIcon, MapPinIcon, StarIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/components/account/bits";
import { ProfilePhoto } from "@/components/members/profile-photo";
import { PhotoGallery } from "@/components/members/photo-gallery";
import { ContactBox } from "@/components/members/contact-box";
import { InterestBox } from "@/components/members/interest-box";
import { ReportProfile } from "@/components/members/report-profile";
import { BlockMember } from "@/components/members/block-member";
import { PROFILE_CREATED_FOR_LABELS } from "@/lib/validation/auth";
import { LABELS } from "@/lib/validation/profile";
import { cmToFeet, placeLine } from "@/lib/profile-format";
import { requireMemberPage } from "@/server/auth/page-guard";
import { AppError } from "@/server/http";
import { ErrorCode } from "@/lib/api-types";
import { db } from "@/server/db";
import { getProfileView, type PaidDetails } from "@/server/services/profile-view.service";

/** The profile ID only (never the name): tab titles show up in history and screen shares. */
export async function generateMetadata({ params }: PageProps<"/profile/[profileId]">): Promise<Metadata> {
  const { profileId } = await params;
  const code = /^NW\d{4,8}$/i.test(profileId) ? profileId.toUpperCase() : null;
  return { title: code ? `Profile ${code}` : "Profile" };
}

type Row = [label: string, value: string | number | null | undefined];
interface Section {
  id: string;
  title: string;
  /** Labels only, so a free member sees what is behind the lock without any of the values. */
  labels: string[];
  rows?: (d: PaidDetails) => Row[];
}

const count = (n: number | null, married: number | null) => (n === null ? null : `${n}${married ? ` (${married} married)` : ""}`);

const SECTIONS: Section[] = [
  {
    id: "about",
    title: "About",
    labels: ["About me"],
  },
  {
    id: "basic",
    title: "Basic details",
    labels: ["Full name", "Profile created by", "Date of birth", "Height", "Marital status", "Caste / sub-caste", "Gothra"],
    rows: (d) => [
      ["Profile created by", PROFILE_CREATED_FOR_LABELS[d.profileCreatedFor]],
      ["Date of birth", formatDate(d.dateOfBirth)],
      ["Height", d.heightCm ? cmToFeet(d.heightCm) : null],
      ["Marital status", d.maritalStatus ? LABELS.maritalStatus[d.maritalStatus] : null],
      ["Caste / sub-caste", [d.caste, d.subCaste].filter(Boolean).join(" / ") || null],
      ["Gothra", d.gothra],
      ["Country", d.country],
    ],
  },
  {
    id: "career",
    title: "Education & career",
    labels: ["Highest education", "Field of study", "Occupation", "Employer", "Annual income"],
    rows: (d) => [
      ["Highest education", d.highestEducation],
      ["Field of study", d.educationField],
      ["Occupation", d.occupation],
      ["Employer", d.employer],
      ["Annual income", d.annualIncome ? LABELS.annualIncome[d.annualIncome] : null],
    ],
  },
  {
    id: "family",
    title: "Family",
    labels: ["Father's occupation", "Mother's occupation", "Brothers", "Sisters", "Family type", "Family values"],
    rows: (d) => [
      ["Father's occupation", d.fatherOccupation],
      ["Mother's occupation", d.motherOccupation],
      ["Brothers", count(d.brothers, d.brothersMarried)],
      ["Sisters", count(d.sisters, d.sistersMarried)],
      ["Family type", d.familyType ? LABELS.familyType[d.familyType] : null],
      ["Family values", d.familyValues ? LABELS.familyValues[d.familyValues] : null],
    ],
  },
  {
    id: "lifestyle",
    title: "Lifestyle",
    labels: ["Diet", "Smoking", "Drinking"],
    rows: (d) => [
      ["Diet", d.diet ? LABELS.diet[d.diet] : null],
      ["Smoking", d.smoking ? LABELS.habit[d.smoking] : null],
      ["Drinking", d.drinking ? LABELS.habit[d.drinking] : null],
    ],
  },
  {
    id: "horoscope",
    title: "Horoscope",
    labels: ["Rashi", "Nakshatra", "Manglik", "Time of birth", "Place of birth"],
    rows: (d) => [
      ["Rashi", d.rashi],
      ["Nakshatra", d.nakshatra],
      ["Manglik", d.manglik ? LABELS.manglik[d.manglik] : null],
      ["Time of birth", d.timeOfBirth],
      ["Place of birth", d.placeOfBirth],
    ],
  },
];

function Rows({ rows }: { rows: Row[] }) {
  const shown = rows.filter(([, v]) => v !== null && v !== undefined && v !== "");
  if (!shown.length) return <p className="text-sm text-muted-foreground">Not filled in yet.</p>;
  return (
    <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
      {shown.map(([label, value]) => (
        <div key={label}>
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className="mt-0.5 text-sm font-medium">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** A section a free member cannot see: its labels over blurred bars. No real values are on the page. */
function Locked({ labels }: { labels: string[] }) {
  return (
    <div className="relative">
      <dl aria-hidden="true" className="grid gap-x-6 gap-y-3 blur-[3px] select-none sm:grid-cols-2">
        {labels.map((label, i) => (
          <div key={label}>
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="mt-1.5 h-3.5 rounded bg-foreground/15" style={{ width: `${55 + ((i * 17) % 40)}%` }} />
          </div>
        ))}
      </dl>
      <div className="absolute inset-0 flex items-center justify-center">
        <Button asChild size="lg" className="h-10 rounded-full px-5 shadow-md">
          <Link href="/plans">
            <LockIcon className="size-4" aria-hidden="true" /> Upgrade to view
          </Link>
        </Button>
      </div>
      <p className="sr-only">These details are shown to paid members.</p>
    </div>
  );
}

async function ProfileBody({ params }: { params: PageProps<"/profile/[profileId]">["params"] }) {
  const auth = await requireMemberPage();
  const { profileId } = await params;

  const own = await db.profile.findUnique({ where: { userId: auth.id }, select: { profileCode: true } });
  if (own?.profileCode === profileId.toUpperCase()) redirect("/account/profile");

  let view;
  try {
    view = await getProfileView(auth.id, profileId);
  } catch (e) {
    if (e instanceof AppError && e.code === ErrorCode.NOT_FOUND) notFound();
    throw e;
  }
  const { card, details } = view;
  const fullName = details ? `${card.firstName} ${details.lastName}` : card.firstName;
  // The name and basics: straight after the photo on phones, at the top of the main column on large screens.
  const header = (className: string) => (
    <header className={cn("space-y-2", className)}>
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-4xl font-semibold sm:text-5xl">{fullName}</h1>
        <span className="rounded-full bg-secondary px-2.5 py-1 text-xs font-semibold text-primary">{card.profileCode}</span>
        {card.highlighted ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-gold/90 px-2.5 py-1 text-xs font-bold text-accent-foreground">
            <StarIcon className="size-3 fill-current" aria-hidden="true" /> Featured
          </span>
        ) : null}
      </div>
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-foreground/80">
        <span>{card.age} years</span>
        {placeLine(card.city, card.state) ? (
          <span className="inline-flex items-center gap-1">
            <MapPinIcon className="size-4 text-primary" aria-hidden="true" />
            {placeLine(card.city, card.state)}
          </span>
        ) : null}
        {card.religion ? <span>{card.religion}</span> : null}
        <span>{card.motherTongue}</span>
      </p>
      {!view.viewer.isPaid ? (
        <p className="text-sm text-muted-foreground">
          You are seeing the free view. <Link href="/plans" className="font-semibold text-primary underline underline-offset-2">Upgrade</Link> to see the full profile and contact details.
        </p>
      ) : null}
    </header>
  );

  return (
    <div className="grid gap-6 lg:grid-cols-[20rem_minmax(0,1fr)]">
      <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
        {view.photoIds.length ? (
          <PhotoGallery ids={view.photoIds} name={card.firstName} />
        ) : (
          <div className="relative overflow-hidden rounded-2xl border">
            <ProfilePhoto name={card.firstName} photo={card.photo} size="large" />
            {card.photo.kind === "PAID_ONLY" ? (
              <Link
                href="/plans"
                className="absolute inset-x-4 bottom-4 inline-flex h-10 items-center justify-center rounded-full bg-gold text-sm font-semibold text-accent-foreground transition-colors hover:bg-gold-soft"
              >
                Upgrade to see photos
              </Link>
            ) : null}
          </div>
        )}
        {header("lg:hidden")}
        <ContactBox profileCode={card.profileCode} name={card.firstName} initial={view.contact} />
        <InterestBox
          profileCode={card.profileCode}
          name={card.firstName}
          interest={view.interest}
          isPaid={view.viewer.isPaid}
          profileLive={view.viewer.profileLive}
          chat={view.chat}
          match={view.match}
        />
        <div className="flex flex-wrap items-start gap-x-2">
          <ReportProfile profileCode={card.profileCode} name={card.firstName} />
          <BlockMember profileCode={card.profileCode} name={card.firstName} />
        </div>
      </aside>

      <div className="space-y-5">
        {header("hidden lg:block")}

        {SECTIONS.map((s) => (
          <section key={s.id} aria-labelledby={`sec-${s.id}`} className="rounded-2xl border bg-card p-5 sm:p-6">
            <h2 id={`sec-${s.id}`} className="mb-4 text-2xl font-semibold">{s.title}</h2>
            {!details ? (
              <Locked labels={s.labels} />
            ) : s.id === "about" ? (
              <p className="text-sm leading-relaxed whitespace-pre-line text-foreground/85">{details.aboutMe || "Not filled in yet."}</p>
            ) : (
              <Rows rows={s.rows ? s.rows(details) : []} />
            )}
          </section>
        ))}
      </div>
    </div>
  );
}

export default function ProfileViewPage(props: PageProps<"/profile/[profileId]">) {
  return (
    <>
      <Link href="/search" className="mb-6 inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
        <ArrowLeftIcon className="size-4" aria-hidden="true" /> Back to search
      </Link>
      <Suspense fallback={<div className="h-[36rem] animate-pulse rounded-2xl bg-muted" aria-hidden="true" />}>
        <ProfileBody params={props.params} />
      </Suspense>
    </>
  );
}
