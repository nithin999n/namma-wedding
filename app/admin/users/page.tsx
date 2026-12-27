import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { SearchIcon } from "lucide-react";
import { StatusBadge, formatDate } from "@/components/account/bits";
import { AdminPhoto } from "@/components/admin/admin-photo";
import { ACCOUNT_STATUS, nf } from "@/components/admin/bits";
import { ExportButton } from "@/components/admin/export-button";
import { Tabs } from "@/components/admin/tabs";
import { Pagination } from "@/components/members/pagination";
import { ageFrom } from "@/lib/profile-format";
import { isSuperAdmin } from "@/lib/roles";
import { MEMBER_TAB_LABELS, MEMBER_TABS, parseQuery, userSearchSchema } from "@/lib/validation/admin";
import { requireAdminPage } from "@/server/auth/page-guard";
import { listPlansForAdmin } from "@/server/services/admin.service";
import { memberTabCounts, searchUsers, type AdminUserRow } from "@/server/services/admin-users.service";

export const metadata: Metadata = { title: "Members" };

const field = "h-11 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40";
const label = "mb-1 block text-xs font-semibold tracking-wide text-muted-foreground uppercase";

const queryOf = (params: Record<string, string | undefined>) => {
  const q = new URLSearchParams(Object.entries(params).flatMap(([k, v]) => (v ? [[k, v]] : []))).toString();
  return q ? `?${q}` : "";
};

function PlanCell({ m }: { m: AdminUserRow }) {
  if (!m.plan) return <>Free</>;
  return m.plan.running ? (
    <>
      <span className="rounded-full bg-gold/25 px-2 py-0.5 text-xs font-semibold">{m.plan.name}</span>
      <span className="block text-xs text-muted-foreground">until {formatDate(m.plan.endsAt)}</span>
    </>
  ) : (
    <>
      Expired
      <span className="block text-xs text-muted-foreground">{m.plan.name}, {formatDate(m.plan.endsAt)}</span>
    </>
  );
}

/** One member: a card on phones, a row on wide screens. */
function MemberRow({ m }: { m: AdminUserRow }) {
  const cap = "text-xs text-muted-foreground lg:hidden";
  return (
    <li className="grid grid-cols-2 gap-x-4 gap-y-3 p-4 text-sm lg:grid-cols-[minmax(0,2.2fr)_minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1.1fr)_minmax(0,1.1fr)_minmax(0,1.2fr)] lg:items-center lg:py-3">
      <Link href={`/admin/users/${m.id}`} className="col-span-2 flex min-w-0 items-center gap-3 hover:underline lg:col-span-1">
        <AdminPhoto id={m.photoId} alt={m.name ? `Photo of ${m.name}` : "Member photo"} className="size-12 rounded-full lg:size-10" sizes="48px" />
        <span className="min-w-0">
          <span className="block font-semibold">
            {m.name ?? "—"}
            {m.isDemo ? <span className="ml-2 rounded-full bg-muted px-2 py-0.5 text-[0.65rem]">Demo</span> : null}
          </span>
          <span className="block truncate text-xs text-muted-foreground">{[m.profileCode, m.gender && m.dateOfBirth ? `${m.gender === "FEMALE" ? "Woman" : "Man"}, ${ageFrom(new Date(m.dateOfBirth))}` : null, m.city].filter(Boolean).join(" · ")}</span>
        </span>
      </Link>
      <div className="col-span-2 min-w-0 lg:col-span-1">
        <span className="block truncate" title={m.email}>{m.email}</span>
        <span className="block text-xs text-muted-foreground">{m.phone ?? "No mobile number"}</span>
      </div>
      <div>
        <span className={cap}>Status</span>
        <span className="block">{m.status === "ACTIVE" && m.profileStatus ? <StatusBadge status={m.profileStatus} /> : ACCOUNT_STATUS[m.status]}</span>
        {m.paused && m.profileStatus === "LIVE" ? <span className="block text-xs text-muted-foreground">Hidden by the member</span> : null}
      </div>
      <div>
        <span className={cap}>Profile complete</span>
        <span className="flex items-center gap-2">
          <span className="h-1.5 w-14 overflow-hidden rounded-full bg-muted" aria-hidden="true"><span className="block h-full bg-primary" style={{ width: `${m.completeness}%` }} /></span>
          <span className="tabular-nums">{m.completeness}%</span>
        </span>
      </div>
      <div>
        <span className={cap}>Plan</span>
        <span className="block"><PlanCell m={m} /></span>
      </div>
      <div>
        <span className={cap}>Joined</span>
        <span className="block">{formatDate(m.createdAt)}</span>
        <span className="block text-xs text-muted-foreground">{m.lastLoginAt ? `Last login ${formatDate(m.lastLoginAt)}` : "Never logged in"}</span>
      </div>
    </li>
  );
}

async function Results({ searchParams }: { searchParams: PageProps<"/admin/users">["searchParams"] }) {
  const admin = await requireAdminPage();
  const f = parseQuery(userSearchSchema, await searchParams);
  const [r, counts, plans] = await Promise.all([searchUsers(f), memberTabCounts(f, MEMBER_TABS), listPlansForAdmin()]);
  const tab = f.tab ?? "all";
  const filters = { q: f.q, gender: f.gender, city: f.city, plan: f.plan, kind: f.kind, from: f.from, to: f.to };
  const withTab = { ...filters, tab: tab === "all" ? undefined : tab, status: f.status };
  return (
    <>
      <Tabs label="Member groups" items={MEMBER_TABS.map((t) => ({ href: `/admin/users${queryOf({ ...filters, tab: t === "all" ? undefined : t })}`, label: MEMBER_TAB_LABELS[t], count: counts[t], active: t === tab }))} />
      <form method="get" className="grid grid-cols-2 gap-3 rounded-2xl border bg-card p-4 md:grid-cols-4 lg:grid-cols-6 lg:items-end">
        {tab === "all" ? null : <input type="hidden" name="tab" value={tab} />}
        <div className="col-span-2 md:col-span-4 lg:col-span-2">
          <label htmlFor="q" className={label}>Search</label>
          <input id="q" name="q" defaultValue={f.q ?? ""} placeholder="Name, email, mobile or NW123456" className={field} />
        </div>
        <div>
          <label htmlFor="gender" className={label}>Gender</label>
          <select id="gender" name="gender" defaultValue={f.gender ?? ""} className={field}>
            <option value="">All</option>
            <option value="FEMALE">Women</option>
            <option value="MALE">Men</option>
          </select>
        </div>
        <div>
          <label htmlFor="city" className={label}>City</label>
          <input id="city" name="city" defaultValue={f.city ?? ""} placeholder="Any" className={field} />
        </div>
        <div>
          <label htmlFor="plan" className={label}>Plan now</label>
          <select id="plan" name="plan" defaultValue={f.plan ?? ""} className={field}>
            <option value="">Any</option>
            {plans.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="kind" className={label}>Real / demo</label>
          <select id="kind" name="kind" defaultValue={f.kind ?? ""} className={field}>
            <option value="">Both</option>
            <option value="real">Real only</option>
            <option value="demo">Demo only</option>
          </select>
        </div>
        <div>
          <label htmlFor="from" className={label}>Joined from</label>
          <input id="from" type="date" name="from" defaultValue={f.from ?? ""} className={field} />
        </div>
        <div>
          <label htmlFor="to" className={label}>Joined to</label>
          <input id="to" type="date" name="to" defaultValue={f.to ?? ""} className={field} />
        </div>
        <button type="submit" className="col-span-2 inline-flex h-11 items-center justify-center gap-2 rounded-full bg-primary px-6 text-sm font-semibold text-primary-foreground hover:bg-maroon-deep md:col-span-1">
          <SearchIcon className="size-4" aria-hidden="true" /> Search
        </button>
      </form>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground" role="status">{nf.format(r.total)} member{r.total === 1 ? "" : "s"}</p>
        {isSuperAdmin(admin.role) ? <ExportButton path={`/admin/users/export${queryOf(withTab)}`} label="Download (CSV)" what="member details" /> : null}
      </div>
      {r.items.length ? (
        <ul className="divide-y rounded-2xl border bg-card">
          <li aria-hidden="true" className="hidden rounded-t-2xl bg-secondary/60 px-4 py-3 text-sm font-semibold lg:grid lg:grid-cols-[minmax(0,2.2fr)_minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1.1fr)_minmax(0,1.1fr)_minmax(0,1.2fr)] lg:gap-x-4">
            <span>Member</span><span>Contact</span><span>Status</span><span>Profile complete</span><span>Plan</span><span>Joined / last login</span>
          </li>
          {r.items.map((m) => (
            <MemberRow key={m.id} m={m} />
          ))}
        </ul>
      ) : (
        <p className="rounded-2xl border bg-card px-4 py-10 text-center text-sm text-muted-foreground">No members match.</p>
      )}
      <Pagination basePath="/admin/users" params={withTab} page={r.page} pageCount={r.pageCount} total={r.total} what="members" />
    </>
  );
}

export default function AdminUsersPage(props: PageProps<"/admin/users">) {
  return (
    <>
      <div>
        <h1 className="text-4xl font-semibold">Members</h1>
        <p className="mt-1 text-sm text-muted-foreground">Who joined, who did not finish, and who is paying. Open a member for everything about them.</p>
      </div>
      <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-muted" aria-hidden="true" />}>
        <Results searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}
