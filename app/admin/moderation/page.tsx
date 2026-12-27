import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { CheckCheckIcon, ImageIcon, SparklesIcon } from "lucide-react";
import { AllClear, NewPhotoCard, NewProfileCard, ReportCard, SectionTitle, nf } from "@/components/admin/bits";
import { requireAdminPage } from "@/server/auth/page-guard";
import { listNewPhotos } from "@/server/services/photo.service";
import { AUTO_HIDE_REPORTS, listReportedProfiles } from "@/server/services/report.service";
import { NEW_PROFILE_DAYS, getDashboardStats, listNewProfiles } from "@/server/services/admin.service";

export const metadata: Metadata = { title: "Moderation" };

async function Moderation({ searchParams }: { searchParams: PageProps<"/admin/moderation">["searchParams"] }) {
  await requireAdminPage();
  // From a notification or email: that member's reports go first.
  const raw = (await searchParams).report;
  const asked = typeof raw === "string" && /^NW\d{4,8}$/i.test(raw) ? raw.toUpperCase() : undefined;
  const [s, reports, newProfiles, newPhotos] = await Promise.all([getDashboardStats(), listReportedProfiles(30, asked), listNewProfiles(50), listNewPhotos(48)]);
  return (
    <>
      <div>
        <h1 className="text-4xl font-semibold">Moderation</h1>
        <p className="mt-1 text-sm text-muted-foreground">Profiles and photos go live at once. Spot-check what is new and act on reports.</p>
      </div>

      <section id="reports" aria-labelledby="reports-title" className="scroll-mt-32 space-y-4">
        <SectionTitle
          id="reports-title"
          title="Reported profiles"
          intro={`Automatically hidden profiles first: a live profile is hidden after reports from ${AUTO_HIDE_REPORTS} different members, until you restore it or disable the account. Warn emails the member; Mark resolved closes the reports; Keep live dismisses them.`}
          count={`${nf.format(s.openReports)} open`}
        />
        {asked && !reports.some((r) => r.profile.profileCode === asked) ? (
          <p role="status" className="rounded-2xl border bg-card p-4 text-sm">
            {asked} has no open reports now: they were already dealt with. <Link href={`/admin/users?q=${asked}`} className="font-semibold text-primary hover:underline">Find {asked}</Link>
          </p>
        ) : null}
        {reports.length ? (
          <div className="space-y-4">
            {reports.map((r) => (
              <ReportCard key={r.profile.id} r={r} />
            ))}
          </div>
        ) : (
          <AllClear icon={CheckCheckIcon} title="No open reports" text="When members report a profile, it appears here." />
        )}
      </section>

      <section id="new-profiles" aria-labelledby="new-profiles-title" className="scroll-mt-32 space-y-4">
        <SectionTitle
          id="new-profiles-title"
          title={`New profiles (last ${NEW_PROFILE_DAYS} days)`}
          intro="Newest first. These went live as soon as the member published them: spot-check them and hide or disable anything that looks wrong."
          count={`${nf.format(s.newProfiles7d)} new`}
        />
        {newProfiles.length ? (
          <div className="space-y-4">
            {newProfiles.map((p) => (
              <NewProfileCard key={p.id} p={p} />
            ))}
          </div>
        ) : (
          <AllClear icon={SparklesIcon} title="No new profiles this week" text="Profiles appear here as soon as members publish them." />
        )}
      </section>

      <section id="photos" aria-labelledby="photos-title" className="scroll-mt-32 space-y-4">
        <SectionTitle
          id="photos-title"
          title="New photos"
          intro="Newest first. Photos are live as soon as they are added. Removing one hides it from members, and the member is emailed your reason."
        />
        {newPhotos.length ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {newPhotos.map((p) => (
              <NewPhotoCard key={p.id} p={p} />
            ))}
          </div>
        ) : (
          <AllClear icon={ImageIcon} title="No photos yet" text="New photos appear here as soon as members add them." />
        )}
      </section>
    </>
  );
}

export default function ModerationPage(props: PageProps<"/admin/moderation">) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-3xl bg-muted" aria-hidden="true" />}>
      <Moderation searchParams={props.searchParams} />
    </Suspense>
  );
}
