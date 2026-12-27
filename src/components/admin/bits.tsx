import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { StatusBadge, formatDate } from "@/components/account/bits";
import { ModerationActions } from "@/components/admin/moderation-actions";
import { RemovePhoto } from "@/components/admin/remove-photo";
import { AdminPhoto } from "@/components/admin/admin-photo";
import { PhotoViewer } from "@/components/admin/photo-viewer";
import { REPORT_REASON_LABELS } from "@/lib/validation/report";
import { PROFILE_CREATED_FOR_LABELS } from "@/lib/validation/auth";
import type { NewPhoto } from "@/server/services/photo.service";
import type { ReportedProfile } from "@/server/services/report.service";
import type { AdminProfile } from "@/server/services/admin.service";

/** Building blocks shared by the admin pages. */

export const nf = new Intl.NumberFormat("en-IN");

export const ACCOUNT_STATUS: Record<string, string> = {
  PENDING_VERIFICATION: "Email not verified",
  ACTIVE: "Active",
  BLOCKED: "Disabled",
  DELETED: "Deleted",
};

export function Tile({ label, value, icon: Icon, highlight = false }: { label: string; value: string; icon: LucideIcon; highlight?: boolean }) {
  return (
    <div className={highlight ? "rounded-2xl border-2 border-gold/60 bg-card p-5" : "rounded-2xl border bg-card p-5"}>
      <div className="flex items-center justify-between gap-3">
        <dt className="text-sm text-muted-foreground">{label}</dt>
        <span className="flex size-9 items-center justify-center rounded-full bg-secondary text-primary">
          <Icon className="size-4" aria-hidden="true" />
        </span>
      </div>
      <dd className="mt-2 font-heading text-4xl leading-none font-semibold text-foreground">{value}</dd>
    </div>
  );
}

export function ProfileSummary({ p }: { p: AdminProfile }) {
  const place = [p.city, p.state].filter(Boolean).join(", ");
  return (
    <div className="flex min-w-0 gap-4">
      <AdminPhoto id={p.photoId} alt={`Main photo of ${p.fullName}`} className="aspect-[4/5] w-20 rounded-xl sm:w-24" />
      <div className="min-w-0 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-2xl font-semibold">
            <Link href={`/admin/users/${p.userId}`} className="hover:underline">{p.fullName}</Link>
          </h3>
          <span className="rounded-full bg-secondary px-2.5 py-0.5 text-xs font-semibold text-primary">{p.profileCode}</span>
          <StatusBadge status={p.status} />
        </div>
        {p.hiddenReason && p.status !== "LIVE" ? <p className="text-xs font-medium text-[#6b5414]">{p.hiddenReason}</p> : null}
        <p className="text-sm text-foreground/80">
          {p.gender === "FEMALE" ? "Bride" : "Groom"}, {p.age} · {p.motherTongue}
          {p.religion ? ` · ${p.religion}` : ""}
          {place ? ` · ${place}` : ""}
        </p>
        <p className="text-sm text-foreground/80">
          {[p.highestEducation, p.occupation].filter(Boolean).join(" · ") || "Education and occupation not given"}
        </p>
        {p.aboutMe ? <p className="line-clamp-3 max-w-2xl text-sm leading-relaxed text-muted-foreground">“{p.aboutMe}”</p> : null}
        <p className="text-xs text-muted-foreground">
          Created by: {PROFILE_CREATED_FOR_LABELS[p.createdFor as keyof typeof PROFILE_CREATED_FOR_LABELS] ?? p.createdFor} ·{" "}
          {p.email} · Live since {p.publishedAt ? formatDate(p.publishedAt) : "—"}
        </p>
      </div>
    </div>
  );
}

export function NewProfileCard({ p }: { p: AdminProfile }) {
  return (
    <article className="flex flex-col gap-5 rounded-2xl border bg-card p-5 sm:p-6 lg:flex-row lg:items-start lg:justify-between">
      <ProfileSummary p={p} />
      <div className="shrink-0">
        <ModerationActions profileId={p.id} name={p.fullName} status={p.status} />
      </div>
    </article>
  );
}

export function ReportCard({ r }: { r: ReportedProfile }) {
  const p = r.profile;
  return (
    <article id={`report-${p.profileCode}`} className={r.status === "HIDDEN" ? "space-y-5 rounded-2xl border-2 border-gold/60 bg-card p-5 sm:p-6" : "space-y-5 rounded-2xl border bg-card p-5 sm:p-6"}>
      <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
        <ProfileSummary p={p} />
        <div className="shrink-0">
          <ModerationActions profileId={p.id} name={p.fullName} status={r.status} hasReports />
        </div>
      </div>
      <div>
        <h4 className="text-sm font-semibold">
          {r.reporters} member{r.reporters === 1 ? "" : "s"} reported this profile
        </h4>
        <ul className="mt-2 divide-y rounded-xl border bg-background text-sm">
          {r.reports.map((x) => (
            <li key={x.id} className="space-y-1 px-4 py-3">
              <p>
                <span className="font-semibold">{REPORT_REASON_LABELS[x.reason]}</span>
                <span className="text-xs text-muted-foreground"> · by {x.reporter} · {formatDate(x.createdAt)}</span>
              </p>
              {x.messageText ? (
                <blockquote className="rounded-lg border-l-3 border-gold bg-secondary/60 px-3 py-2 text-foreground/85">
                  <span className="block text-xs font-semibold text-muted-foreground">Reported message</span>
                  <span className="whitespace-pre-line">{x.messageText}</span>
                </blockquote>
              ) : null}
              {x.details ? <p className="leading-relaxed whitespace-pre-line text-foreground/85">{x.details}</p> : null}
            </li>
          ))}
        </ul>
      </div>
      {r.photoIds.length ? (
        <div>
          <h4 className="text-sm font-semibold">Photos</h4>
          <ul className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {r.photoIds.map((id, i) => (
              <li key={id} className="space-y-2">
                <AdminPhoto id={id} alt={`Photo ${i + 1} of ${p.fullName}`} className="aspect-[4/5] w-full rounded-xl" sizes="160px" />
                <RemovePhoto photoId={id} compact />
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </article>
  );
}

export function NewPhotoCard({ p }: { p: NewPhoto }) {
  return (
    <article className="flex flex-col overflow-hidden rounded-2xl border bg-card">
      <PhotoViewer id={p.id} size="lg" alt={`Photo of ${p.fullName}`} caption={`${p.fullName} · ${p.profileCode}`} className="aspect-[4/5] w-full" sizes="(min-width: 1280px) 300px, (min-width: 640px) 45vw, 50vw" />
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-lg font-semibold">
              <Link href={`/admin/users/${p.userId}`} className="hover:underline">{p.fullName}</Link>
            </h3>
            <span className="rounded-full bg-secondary px-2 py-0.5 text-[0.7rem] font-semibold text-primary">{p.profileCode}</span>
          </div>
          <p className="text-xs text-muted-foreground">
            {p.gender === "FEMALE" ? "Bride" : "Groom"} · {p.email}
          </p>
          <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              Profile <StatusBadge status={p.profileStatus} />
            </span>
            {p.isPrimary ? <span className="font-semibold text-primary">Main photo</span> : null}
            {p.privateToPaid ? <span>Paid members only</span> : null}
            <span>Added {formatDate(p.createdAt)}</span>
          </p>
          {p.openReports.length ? <p className="text-xs font-semibold text-destructive">Open report: {p.openReports.join(", ")}</p> : null}
          {p.removed ? <p className="text-xs font-medium text-[#6b5414]">Removed: {p.removedReason ?? "no reason kept"}</p> : null}
        </div>
        <div className="mt-auto space-y-2">
          {p.removed ? null : <RemovePhoto photoId={p.id} compact />}
          <ModerationActions profileId={p.profileId} name={p.fullName} status={p.profileStatus} size="sm" />
        </div>
      </div>
    </article>
  );
}

export function AllClear({ icon: Icon, title, text }: { icon: LucideIcon; title: string; text: string }) {
  return (
    <div className="flex flex-col items-center rounded-2xl border bg-card px-6 py-10 text-center">
      <span className="flex size-12 items-center justify-center rounded-full bg-gold/15 text-primary ring-1 ring-gold/40">
        <Icon className="size-5" aria-hidden="true" />
      </span>
      <h3 className="mt-3 text-xl font-semibold">{title}</h3>
      <p className="mt-1 text-sm text-muted-foreground">{text}</p>
    </div>
  );
}

export function SectionTitle({ id, title, intro, count }: { id: string; title: string; intro: string; count?: string }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2 id={id} className="text-3xl font-semibold">{title}</h2>
        <p className="text-sm text-muted-foreground">{intro}</p>
      </div>
      {count ? <span className="rounded-full bg-secondary px-3 py-1 text-sm font-semibold text-primary">{count}</span> : null}
    </div>
  );
}

