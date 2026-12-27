import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRightIcon, SearchIcon } from "lucide-react";
import { formatDate } from "@/components/account/bits";
import { AdminPhoto } from "@/components/admin/admin-photo";
import { nf } from "@/components/admin/bits";
import { ExportButton } from "@/components/admin/export-button";
import { EndedLine, MatchBadge } from "@/components/admin/match-bits";
import { Pagination } from "@/components/members/pagination";
import { MATCH_STATUS_LABELS, MATCH_STATUSES, matchFilterSchema } from "@/lib/match-rules";
import { isSuperAdmin } from "@/lib/roles";
import { parseQuery } from "@/lib/validation/admin";
import { requireAdminPage } from "@/server/auth/page-guard";
import { searchMatches, type MatchMember, type MatchRow } from "@/server/services/admin-matches.service";

export const metadata: Metadata = { title: "Matches" };

const field = "h-11 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40";
const label = "mb-1 block text-xs font-semibold tracking-wide text-muted-foreground uppercase";

const queryOf = (params: Record<string, string | undefined>) => {
  const q = new URLSearchParams(Object.entries(params).flatMap(([k, v]) => (v ? [[k, v]] : []))).toString();
  return q ? `?${q}` : "";
};

function Person({ m, role }: { m: MatchMember; role: string }) {
  return (
    <div className="flex min-w-0 gap-3">
      <AdminPhoto id={m.photoId} alt={`Photo of ${m.name}`} className="aspect-[4/5] w-16 shrink-0 rounded-xl" sizes="64px" />
      <div className="min-w-0 text-sm">
        <p className="text-xs text-muted-foreground">{role}</p>
        <p className="font-semibold break-words">{m.name}{m.age !== null ? `, ${m.age}` : ""}</p>
        <p className="text-foreground/80">{[m.city, m.religion].filter(Boolean).join(" · ") || "—"}</p>
        <p className="text-xs text-muted-foreground">
          {[m.profileCode, m.deleted ? "Account deleted" : m.plan?.running ? m.plan.name : m.plan ? "Expired plan" : "Free"].filter(Boolean).join(" · ")}
        </p>
      </div>
    </div>
  );
}

function Row({ m }: { m: MatchRow }) {
  return (
    <li className="space-y-4 p-4 sm:p-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Person m={m.sender} role="Sent the interest" />
        <Person m={m.receiver} role="Accepted it" />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3 text-sm">
        <div className="space-y-1">
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <MatchBadge status={m.status} />
            <span className="text-muted-foreground">Sent {formatDate(m.sentAt)} · accepted {formatDate(m.acceptedAt)}</span>
          </p>
          <EndedLine reason={m.endedReason} />
        </div>
        <Link href={`/admin/matches/${m.id}`} aria-label={`Open the match of ${m.sender.name} and ${m.receiver.name}`} className="inline-flex h-11 items-center gap-1.5 rounded-full border px-5 text-sm font-semibold text-primary transition-colors hover:border-gold/60">
          Open <ArrowRightIcon className="size-4" aria-hidden="true" />
        </Link>
      </div>
    </li>
  );
}

async function Results({ searchParams }: { searchParams: PageProps<"/admin/matches">["searchParams"] }) {
  const admin = await requireAdminPage();
  const f = parseQuery(matchFilterSchema, await searchParams);
  const r = await searchMatches(f);
  const params = { q: f.q, status: f.status, city: f.city, religion: f.religion, from: f.from, to: f.to, story: f.story };
  const filtered = Object.values(params).some(Boolean);
  return (
    <>
      {f.story ? (
        <p className="text-sm">Showing stories to review. <Link href="/admin/matches" className="font-semibold text-primary underline underline-offset-2">Show all matches</Link></p>
      ) : r.storiesToReview ? (
        <p role="status" className="rounded-2xl border-2 border-gold/60 bg-card p-4 text-sm font-medium">
          {r.storiesToReview} success stor{r.storiesToReview === 1 ? "y waits" : "ies wait"} for your approval.{" "}
          <Link href="/admin/matches?story=review" className="font-semibold text-primary underline underline-offset-2">Review</Link>
        </p>
      ) : null}
      <form method="get" className="grid grid-cols-2 gap-3 rounded-2xl border bg-card p-4 md:grid-cols-4 lg:grid-cols-8 lg:items-end">
        <div className="col-span-2 md:col-span-4 lg:col-span-2">
          <label htmlFor="q" className={label}>Search</label>
          <input id="q" name="q" defaultValue={f.q ?? ""} placeholder="Name or NW123456" className={field} />
        </div>
        <div>
          <label htmlFor="status" className={label}>Status</label>
          <select id="status" name="status" defaultValue={f.status ?? ""} className={field}>
            <option value="">All</option>
            {MATCH_STATUSES.map((s) => (
              <option key={s} value={s}>{MATCH_STATUS_LABELS[s]}</option>
            ))}
            <option value="ENDED">Ended</option>
          </select>
        </div>
        <div>
          <label htmlFor="city" className={label}>City</label>
          <input id="city" name="city" defaultValue={f.city ?? ""} placeholder="Any" className={field} />
        </div>
        <div>
          <label htmlFor="religion" className={label}>Religion</label>
          <input id="religion" name="religion" defaultValue={f.religion ?? ""} placeholder="Any" className={field} />
        </div>
        <div>
          <label htmlFor="from" className={label}>Accepted from</label>
          <input id="from" type="date" name="from" defaultValue={f.from ?? ""} className={field} />
        </div>
        <div>
          <label htmlFor="to" className={label}>Accepted to</label>
          <input id="to" type="date" name="to" defaultValue={f.to ?? ""} className={field} />
        </div>
        <button type="submit" className="inline-flex h-11 items-center justify-center gap-2 self-end rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground hover:bg-maroon-deep">
          <SearchIcon className="size-4" aria-hidden="true" /> Search
        </button>
      </form>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground" role="status">{nf.format(r.total)} match{r.total === 1 ? "" : "es"}</p>
        {isSuperAdmin(admin.role) ? <ExportButton path={`/admin/matches/export${queryOf(params)}`} label="Download (CSV)" what="matches" /> : null}
      </div>
      {r.items.length ? (
        <ul className="divide-y rounded-2xl border bg-card">
          {r.items.map((m) => (
            <Row key={m.id} m={m} />
          ))}
        </ul>
      ) : (
        <p className="rounded-2xl border bg-card px-4 py-10 text-center text-sm text-muted-foreground">
          {filtered ? "No matches fit these filters." : "No matches yet. When a member accepts an interest, the couple appears here."}
        </p>
      )}
      <Pagination basePath="/admin/matches" params={params} page={r.page} pageCount={r.pageCount} total={r.total} what="matches" />
    </>
  );
}

export default function AdminMatchesPage(props: PageProps<"/admin/matches">) {
  return (
    <>
      <div>
        <h1 className="text-4xl font-semibold">Matches</h1>
        <p className="mt-1 text-sm text-muted-foreground">Couples who found each other: every interest that was accepted, newest first.</p>
      </div>
      <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-muted" aria-hidden="true" />}>
        <Results searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}
