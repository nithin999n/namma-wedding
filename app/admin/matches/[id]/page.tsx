import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon } from "lucide-react";
import { formatDate } from "@/components/account/bits";
import { AdminPhoto } from "@/components/admin/admin-photo";
import { ACCOUNT_STATUS } from "@/components/admin/bits";
import { FullProfile } from "@/components/admin/full-profile";
import { MatchStatusForm, StoryReview } from "@/components/admin/match-actions";
import { EndedLine, MatchBadge } from "@/components/admin/match-bits";
import { AddNote } from "@/components/admin/member-notes";
import { PhotoViewer } from "@/components/admin/photo-viewer";
import { MATCH_STATUS_LABELS } from "@/lib/match-rules";
import { requireAdminPage } from "@/server/auth/page-guard";
import { getMatchDetail, logMatchView, type MatchDetail, type MatchPerson } from "@/server/services/admin-matches.service";

export const metadata: Metadata = { title: "Match" };

const dateTime = (iso: string) => new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(new Date(iso));
const card = "rounded-2xl border bg-card p-5 sm:p-6";

function Person({ p, role }: { p: MatchPerson; role: string }) {
  const u = p.detail;
  const name = u.name ?? "Deleted member";
  const rows: Array<[string, string]> = [
    ["Email", u.status === "DELETED" ? "—" : `${u.email}${u.emailVerifiedAt ? "" : " (not verified)"}`],
    ["Mobile", u.phone ? `${u.phone} · ${u.phoneVerified ? "verified" : "not verified"}` : "—"],
    ["Plan", u.plan ? `${u.plan.name}, ${u.plan.running ? "until" : "expired"} ${formatDate(u.plan.endsAt)}` : "Free"],
    ["Account", `${ACCOUNT_STATUS[u.status] ?? u.status}${u.paused ? " · profile hidden by the member" : ""}`],
    ["Last active", u.lastLoginAt ? dateTime(u.lastLoginAt) : "Never"],
  ];
  return (
    <div className="min-w-0 space-y-4">
      <section aria-label={name} className={`${card} space-y-4`}>
        <div className="flex gap-4">
          <AdminPhoto id={u.photoId} alt={`Photo of ${name}`} className="aspect-[4/5] w-24 shrink-0 rounded-2xl" />
          <div className="min-w-0 space-y-1.5">
            <p className="text-xs text-muted-foreground">{role}</p>
            <h2 className="text-2xl font-semibold break-words">{name}</h2>
            {u.profileCode ? <p className="text-sm font-semibold text-primary">{u.profileCode}</p> : null}
            <Link href={`/admin/users/${u.id}`} className="inline-flex min-h-11 items-center text-sm font-semibold text-primary hover:underline">Open member page</Link>
          </div>
        </div>
        <dl className="divide-y text-sm">
          {rows.map(([k, v]) => (
            <div key={k} className="grid grid-cols-[minmax(0,1fr)_minmax(0,2.4fr)] gap-3 py-2">
              <dt className="text-muted-foreground">{k}</dt>
              <dd className="font-medium break-words">{v}</dd>
            </div>
          ))}
        </dl>
        {u.photos.length ? (
          <ul className="grid grid-cols-3 gap-2">
            {u.photos.map((x, i) => (
              <li key={x.id} className="text-xs">
                {x.fileExists ? (
                  <PhotoViewer id={x.id} alt={`Photo ${i + 1} of ${name}`} caption={name} className="aspect-[4/5] w-full rounded-xl" sizes="160px" />
                ) : (
                  <p className="flex aspect-[4/5] items-center justify-center rounded-xl bg-secondary p-2 text-center text-muted-foreground">File deleted</p>
                )}
                {x.removed ? <p className="mt-1 font-medium text-[#6b5414]">Removed</p> : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No photos.</p>
        )}
      </section>
      {p.full && u.status !== "DELETED" ? <FullProfile p={p.full} title={`${p.full.firstName}'s details`} narrow /> : null}
    </div>
  );
}

function Timeline({ m }: { m: MatchDetail }) {
  const s = m.sender.detail;
  const r = m.receiver.detail;
  const code = (u: MatchPerson["detail"]) => u.profileCode ?? "member";
  const dated: Array<{ at: string; text: string }> = [
    { at: m.sentAt, text: `${s.name ?? code(s)} sent the interest` },
    { at: m.acceptedAt, text: `${r.name ?? code(r)} accepted it` },
    ...(m.chatStartedAt ? [{ at: m.chatStartedAt, text: "Chat started" }] : []),
    ...(m.endedAt ? [{ at: m.endedAt, text: "Match ended" }] : []),
  ].sort((a, b) => a.at.localeCompare(b.at));
  return (
    <section aria-labelledby="timeline-title" className={card}>
      <h2 id="timeline-title" className="text-2xl font-semibold">Timeline</h2>
      <ol className="mt-4 space-y-4 border-l-2 border-gold/50 pl-5 text-sm">
        {dated.map((e) => (
          <li key={`${e.at}-${e.text}`} className="relative">
            <span className="absolute top-1.5 -left-[1.6rem] size-2.5 rounded-full bg-primary" aria-hidden="true" />
            <p className="font-medium">{e.text}</p>
            <p className="text-xs text-muted-foreground">{dateTime(e.at)}</p>
          </li>
        ))}
      </ol>
      <dl className="mt-4 divide-y border-t text-sm">
        {(
          [
            ["Chat started", m.chatStartedAt ? "Yes" : "No"],
            [`${s.name ?? code(s)} last active`, s.lastLoginAt ? dateTime(s.lastLoginAt) : "Never"],
            [`${r.name ?? code(r)} last active`, r.lastLoginAt ? dateTime(r.lastLoginAt) : "Never"],
          ] as const
        ).map(([k, v], i) => (
          <div key={i} className="flex flex-wrap justify-between gap-x-4 py-2">
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="font-medium">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-xs text-muted-foreground">Chat messages are private and are not shown to staff.</p>
    </section>
  );
}

function StoryCard({ m, story: s }: { m: MatchDetail; story: NonNullable<MatchDetail["story"]> }) {
  const both = s.senderConsents && s.receiverConsents;
  const agreed = (yes: boolean, p: MatchPerson) => `${p.detail.name ?? "Member"}: ${yes ? "agreed to publish" : "has not agreed"}`;
  return (
    <section id="story" aria-labelledby="story-title" className={`${card} scroll-mt-32 space-y-4`}>
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="story-title" className="text-2xl font-semibold">Success story</h2>
        <span className="rounded-full bg-secondary px-3 py-1 text-xs font-semibold text-primary">{s.status === "APPROVED" ? "Published" : s.status === "REJECTED" ? "Refused" : both ? "Waiting for approval" : "Waiting for the couple"}</span>
      </div>
      <ul className="text-sm text-muted-foreground">
        <li>{agreed(s.senderConsents, m.sender)}</li>
        <li>{agreed(s.receiverConsents, m.receiver)}</li>
      </ul>
      {s.hasPhoto ? (
        // Served by the admin-only route at its own shape.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`/api/v1/admin/matches/${m.id}/story/photo?v=${s.photoVersion}`} alt="Photo sent with the story" className="max-h-96 w-auto max-w-full rounded-xl border" />
      ) : null}
      <p className="max-w-3xl break-words whitespace-pre-line">{s.body}</p>
      {s.rejectedReason ? <p className="text-sm font-medium text-[#6b5414]">Refused: {s.rejectedReason}</p> : null}
      {m.endedAt || s.status === "REJECTED" ? null : <StoryReview matchId={m.id} canApprove={both} published={s.status === "APPROVED"} />}
    </section>
  );
}

async function Match({ params }: { params: PageProps<"/admin/matches/[id]">["params"] }) {
  const admin = await requireAdminPage();
  const { id } = await params;
  const m = await getMatchDetail(id);
  if (!m) notFound();
  await logMatchView(admin.id, m);

  return (
    <>
      <Link href="/admin/matches" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
        <ArrowLeftIcon className="size-4" aria-hidden="true" /> Matches
      </Link>
      <section className="space-y-5 rounded-3xl border bg-card p-6 sm:p-8">
        <div className="space-y-2">
          <h1 className="text-3xl font-semibold break-words sm:text-4xl">{m.sender.detail.name ?? "Member"} and {m.receiver.detail.name ?? "member"}</h1>
          <p className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
            <MatchBadge status={m.status} /> Matched on {formatDate(m.acceptedAt)}
          </p>
          <EndedLine reason={m.endedReason} />
          {(m.sender.confirmedAt === null) !== (m.receiver.confirmedAt === null) ? (
            <p className="text-sm font-medium">{(m.sender.confirmedAt ? m.sender : m.receiver).detail.name ?? "One member"} says they are getting married. The other has not confirmed yet.</p>
          ) : null}
        </div>
        <MatchStatusForm key={m.status} matchId={m.id} status={m.status} />
      </section>

      {m.story ? <StoryCard m={m} story={m.story} /> : null}

      <div className="grid gap-6 lg:grid-cols-2">
        <Timeline m={m} />
        <section aria-labelledby="notes-title" className={`${card} space-y-4`}>
          <div>
            <h2 id="notes-title" className="text-2xl font-semibold">Private notes</h2>
            <p className="text-sm text-muted-foreground">Only the team sees these.</p>
          </div>
          {m.notes.length ? (
            <ul className="divide-y text-sm">
              {m.notes.map((n) => (
                <li key={n.id} className="py-3">
                  <p className="break-words whitespace-pre-line">{n.body}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{n.adminEmail} · {dateTime(n.createdAt)}</p>
                </li>
              ))}
            </ul>
          ) : null}
          <AddNote path={`/admin/matches/${m.id}/notes`} />
        </section>
      </div>

      <section aria-labelledby="history-title" className={card}>
        <h2 id="history-title" className="text-2xl font-semibold">Status history</h2>
        {m.events.length ? (
          <ul className="mt-3 divide-y text-sm">
            {m.events.map((e) => (
              <li key={e.id} className="py-3">
                {e.toStatus ? <p className="font-semibold">{e.fromStatus ? `${MATCH_STATUS_LABELS[e.fromStatus]} → ` : ""}{MATCH_STATUS_LABELS[e.toStatus]}</p> : null}
                {e.detail ? <p className="break-words text-foreground/85">{e.detail}</p> : null}
                <p className="mt-0.5 text-xs text-muted-foreground">{e.by ?? "Automatic"} · {dateTime(e.createdAt)}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-muted-foreground">No changes yet.</p>
        )}
      </section>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        <Person p={m.sender} role="Sent the interest" />
        <Person p={m.receiver} role="Accepted it" />
      </div>
    </>
  );
}

export default function AdminMatchPage(props: PageProps<"/admin/matches/[id]">) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-3xl bg-muted" aria-hidden="true" />}>
      <Match params={props.params} />
    </Suspense>
  );
}
