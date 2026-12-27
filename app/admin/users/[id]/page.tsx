import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon } from "lucide-react";
import { StatusBadge, formatDate } from "@/components/account/bits";
import { AdminPhoto } from "@/components/admin/admin-photo";
import { ACCOUNT_STATUS } from "@/components/admin/bits";
import { ModerationActions } from "@/components/admin/moderation-actions";
import { MemberActions } from "@/components/admin/member-actions";
import { RemovePhoto } from "@/components/admin/remove-photo";
import { FullProfile } from "@/components/admin/full-profile";
import { AddNote } from "@/components/admin/member-notes";
import { PhotoViewer } from "@/components/admin/photo-viewer";
import { formatRupees } from "@/lib/money";
import { REPORT_REASON_LABELS } from "@/lib/validation/report";
import type { ReportReason } from "@/generated/prisma/enums";
import { requireAdminPage } from "@/server/auth/page-guard";
import { getUserDetail, logMemberView } from "@/server/services/admin-users.service";
import { getMyProfile } from "@/server/services/profile.service";
import { listAdminActions } from "@/server/services/admin-log.service";

export const metadata: Metadata = { title: "Member" };

const dateTime = (iso: string) => new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(new Date(iso));

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-4 py-2.5">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-medium break-words">{children}</dd>
    </div>
  );
}

async function Member({ params }: { params: PageProps<"/admin/users/[id]">["params"] }) {
  const admin = await requireAdminPage();
  const { id } = await params;
  const [u, log, full] = await Promise.all([
    getUserDetail(id),
    listAdminActions({ targetUserId: id, limit: 30 }),
    getMyProfile(id),
  ]);
  if (!u) notFound();
  await logMemberView(admin.id, u);
  const name = u.name ?? u.email;
  const openReports = u.reportsAgainst.filter((r) => r.status === "OPEN").length;

  return (
    <>
      <Link href="/admin/users" className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
        <ArrowLeftIcon className="size-4" aria-hidden="true" /> Members
      </Link>
      <section className="flex flex-col gap-6 rounded-3xl border bg-card p-6 sm:p-8 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex gap-5">
          <AdminPhoto id={u.photoId} alt={`Photo of ${name}`} className="aspect-[4/5] w-24 rounded-2xl" />
          <div className="space-y-2">
            <h1 className="text-4xl font-semibold">{name}</h1>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              {u.profileCode ? <span className="rounded-full bg-secondary px-3 py-1 text-xs font-semibold text-primary">{u.profileCode}</span> : null}
              {u.profileStatus ? <StatusBadge status={u.profileStatus} /> : null}
              <span className="text-muted-foreground">Account: {ACCOUNT_STATUS[u.status] ?? u.status}</span>
              {u.paid ? <span className="rounded-full bg-gold/25 px-2 py-0.5 text-xs font-semibold">Paid</span> : null}
              {u.isDemo ? <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-semibold">Demo</span> : null}
            </div>
            {u.hiddenReason && u.profileStatus !== "LIVE" ? <p className="text-xs font-medium text-[#6b5414]">{u.hiddenReason}</p> : null}
            {u.blockedReason ? <p className="text-xs font-medium text-[#6b5414]">Disabled: {u.blockedReason}</p> : null}
            {u.paused ? <p className="text-xs font-medium text-[#6b5414]">The member has hidden this profile for now.</p> : null}
          </div>
        </div>
        <div className="space-y-3">
          {u.profileId && u.profileStatus && u.status !== "DELETED" ? (
            <ModerationActions profileId={u.profileId} name={name} status={u.profileStatus} hasReports={openReports > 0} allowWarn allowDisable={false} />
          ) : null}
          <MemberActions userId={u.id} name={name} status={u.status} />
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section aria-labelledby="account-title" className="rounded-2xl border bg-card p-6">
          <h2 id="account-title" className="text-2xl font-semibold">Account</h2>
          <dl className="mt-3 divide-y text-sm">
            <Row label="Email">{u.email}{u.emailVerifiedAt ? "" : " (not verified)"}</Row>
            <Row label="Mobile">{u.phone ? `${u.phone} · ${u.phoneVerified ? "verified" : "not verified"}` : "—"}</Row>
            <Row label="Joined">{dateTime(u.createdAt)}</Row>
            <Row label="Last login">{u.lastLoginAt ? dateTime(u.lastLoginAt) : "Never"}</Row>
            {u.deletedAt ? <Row label="Deleted">{dateTime(u.deletedAt)}</Row> : null}
            <Row label="Membership">
              {u.membership ? `${u.membership.planName} until ${formatDate(u.membership.endsAt)} · ${u.membership.contactViewsUsed}/${u.membership.contactViewLimit} contacts` : "Free"}
            </Row>
          </dl>
        </section>
        <section aria-labelledby="profile-title" className="rounded-2xl border bg-card p-6">
          <h2 id="profile-title" className="text-2xl font-semibold">Profile</h2>
          <dl className="mt-3 divide-y text-sm">
            <Row label="Gender / born">{u.gender ? `${u.gender === "FEMALE" ? "Female" : "Male"} · ${u.dateOfBirth ? formatDate(u.dateOfBirth) : "—"}` : "—"}</Row>
            <Row label="Complete">{u.completeness}%{u.missingSections.length ? <span className="block text-xs font-normal text-muted-foreground">Missing: {u.missingSections.join(", ")}</span> : null}</Row>
            <Row label="Interests">{u.interests.sent} sent · {u.interests.received} received · {u.interests.accepted} accepted</Row>
            <Row label="Live since">{u.publishedAt ? formatDate(u.publishedAt) : "Not published"}</Row>
            <Row label="Public preview">{u.showInPreview ? "On (shown to visitors)" : "Off"}</Row>
            <Row label="Photos shown to">{u.photoVisibility === "PAID_MEMBERS" ? "Paid members only" : "All members"}</Row>
          </dl>
          {u.profileCode && u.profileStatus === "LIVE" ? (
            <p className="mt-3 text-xs text-muted-foreground">Members see this profile at /profile/{u.profileCode}.</p>
          ) : null}
        </section>
      </div>

      {full ? <FullProfile p={full} /> : null}

      <section aria-labelledby="photos-title" className="space-y-3">
        <h2 id="photos-title" className="text-2xl font-semibold">Photos ({u.photos.length})</h2>
        {u.photos.length ? (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {u.photos.map((x, i) => (
              <li key={x.id} className="space-y-2 text-xs">
                {x.fileExists ? (
                  <PhotoViewer id={x.id} alt={`Photo ${i + 1} of ${name}`} caption={name} className="aspect-[4/5] w-full rounded-xl" sizes="200px" />
                ) : (
                  <p className="flex aspect-[4/5] items-center justify-center rounded-xl bg-secondary p-3 text-center text-muted-foreground">File deleted</p>
                )}
                <p className="text-muted-foreground">{x.isPrimary && !x.removed ? "Main photo · " : ""}Added {formatDate(x.createdAt)}</p>
                {x.removed ? <p className="font-medium text-[#6b5414]">Removed{x.removedAt ? ` ${formatDate(x.removedAt)}` : ""}: {x.removedReason ?? "no reason kept"}</p> : <RemovePhoto photoId={x.id} compact />}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No photos.</p>
        )}
      </section>

      <section aria-labelledby="notes-title" className="space-y-4 rounded-2xl border bg-card p-5 sm:p-6">
        <div>
          <h2 id="notes-title" className="text-2xl font-semibold">Private notes</h2>
          <p className="text-sm text-muted-foreground">Only the team sees these.</p>
        </div>
        {u.notes.length ? (
          <ul className="divide-y text-sm">
            {u.notes.map((n) => (
              <li key={n.id} className="py-3">
                <p className="break-words whitespace-pre-line">{n.body}</p>
                <p className="mt-1 text-xs text-muted-foreground">{n.adminEmail} · {dateTime(n.createdAt)}</p>
              </li>
            ))}
          </ul>
        ) : null}
        <AddNote path={`/admin/users/${u.id}/notes`} />
      </section>

      <section aria-labelledby="reports-title" className="space-y-3">
        <h2 id="reports-title" className="text-2xl font-semibold">Reports about this member ({u.reportsAgainst.length})</h2>
        {u.reportsAgainst.length ? (
          <ul className="divide-y rounded-2xl border bg-card text-sm">
            {u.reportsAgainst.map((r) => (
              <li key={r.id} className="space-y-1 px-4 py-3">
                <p>
                  <span className="font-semibold">{REPORT_REASON_LABELS[r.reason as ReportReason] ?? r.reason}</span>
                  <span className="text-xs text-muted-foreground"> · {r.status.toLowerCase()} · by {r.reporter} · {formatDate(r.createdAt)}</span>
                </p>
                {r.messageText ? (
                  <blockquote className="rounded-lg border-l-3 border-gold bg-secondary/60 px-3 py-2 text-foreground/85">
                    <span className="block text-xs font-semibold text-muted-foreground">Reported message</span>
                    <span className="break-words whitespace-pre-line">{r.messageText}</span>
                  </blockquote>
                ) : null}
                {r.details ? <p className="break-words whitespace-pre-line text-foreground/85">{r.details}</p> : null}
                {r.adminNote ? <p className="text-xs text-muted-foreground">Outcome: {r.adminNote}</p> : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No reports.</p>
        )}
      </section>

      <section aria-labelledby="made-title" className="space-y-3">
        <h2 id="made-title" className="text-2xl font-semibold">Reports this member made ({u.reportsMade})</h2>
        {u.reportsMadeList.length ? (
          <ul className="divide-y rounded-2xl border bg-card text-sm">
            {u.reportsMadeList.map((r) => (
              <li key={r.id} className="space-y-1 px-4 py-3">
                <p>
                  <span className="font-semibold">{REPORT_REASON_LABELS[r.reason as ReportReason] ?? r.reason}</span>
                  <span className="text-xs text-muted-foreground"> · {r.status.toLowerCase()} · about <Link href={`/admin/users/${r.aboutUserId}`} className="font-semibold text-primary hover:underline">{r.about}</Link> · {formatDate(r.createdAt)}</span>
                </p>
                {r.details ? <p className="break-words whitespace-pre-line text-foreground/85">{r.details}</p> : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">None.</p>
        )}
      </section>

      <section id="payments" aria-labelledby="orders-title" className="scroll-mt-32 space-y-3">
        <h2 id="orders-title" className="text-2xl font-semibold">Payments</h2>
        {u.orders.length ? (
          <ul className="divide-y rounded-2xl border bg-card text-sm">
            {u.orders.map((o) => (
              <li key={o.id} className="flex flex-wrap justify-between gap-2 px-4 py-3">
                <span>{o.plan} · {o.status}{o.isTest ? " · test, no money" : ""} · {o.provider}</span>
                <span className="font-semibold">{formatRupees(o.amountPaise)} · {formatDate(o.createdAt)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No payments.</p>
        )}
      </section>

      <section aria-labelledby="logins-title" className="space-y-3">
        <h2 id="logins-title" className="text-2xl font-semibold">Login history</h2>
        {u.logins.length ? (
          <ul className="divide-y rounded-2xl border bg-card text-sm">
            {u.logins.map((l) => (
              <li key={l.id} className="flex flex-wrap justify-between gap-x-4 px-4 py-2.5">
                <span className="font-medium">{dateTime(l.createdAt)}</span>
                <span className="text-muted-foreground">{l.device ?? "Unknown device"}{l.ip ? ` · ${l.ip}` : ""}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No logins recorded yet.</p>
        )}
      </section>

      <section aria-labelledby="log-title" className="space-y-3">
        <h2 id="log-title" className="text-2xl font-semibold">Admin actions on this member</h2>
        {log.items.length ? (
          <ul className="divide-y rounded-2xl border bg-card text-sm">
            {log.items.map((e) => (
              <li key={e.id} className="px-4 py-3">
                <span className="font-semibold">{e.actionLabel}</span>
                <span className="text-xs text-muted-foreground"> · {e.adminEmail} · {dateTime(e.createdAt)}</span>
                {e.detail ? <p className="text-foreground/80">{e.detail}</p> : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">None yet.</p>
        )}
      </section>
    </>
  );
}

export default function AdminMemberPage(props: PageProps<"/admin/users/[id]">) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-3xl bg-muted" aria-hidden="true" />}>
      <Member params={props.params} />
    </Suspense>
  );
}
