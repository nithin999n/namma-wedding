import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { DownloadIcon, SearchIcon } from "lucide-react";
import { StatusBadge, formatDate } from "@/components/account/bits";
import { AdminPhoto } from "@/components/admin/admin-photo";
import { ACCOUNT_STATUS, nf } from "@/components/admin/bits";
import { Pagination } from "@/components/members/pagination";
import { ageFrom } from "@/lib/profile-format";
import { isSuperAdmin } from "@/lib/roles";
import { parseQuery, userSearchSchema } from "@/lib/validation/admin";
import { requireAdminPage } from "@/server/auth/page-guard";
import { searchUsers } from "@/server/services/admin-users.service";

export const metadata: Metadata = { title: "Members" };

const field = "h-11 rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40";

async function Results({ searchParams }: { searchParams: PageProps<"/admin/users">["searchParams"] }) {
  const admin = await requireAdminPage();
  const f = parseQuery(userSearchSchema, await searchParams);
  const r = await searchUsers(f);
  const filters = { q: f.q, status: f.status, gender: f.gender, kind: f.kind, from: f.from, to: f.to };
  const query = new URLSearchParams(Object.entries(filters).flatMap(([k, v]) => (v ? [[k, v]] : []))).toString();
  return (
    <>
      <form method="get" className="flex flex-wrap gap-3 rounded-2xl border bg-card p-4">
        <label htmlFor="q" className="sr-only">Search</label>
        <input id="q" name="q" defaultValue={f.q ?? ""} placeholder="Name, email, phone or profile ID (NW123456)" className={`${field} min-w-0 flex-1 basis-64`} />
        <label htmlFor="status" className="sr-only">Account status</label>
        <select id="status" name="status" defaultValue={f.status ?? ""} className={field}>
          <option value="">All but deleted</option>
          {Object.entries(ACCOUNT_STATUS).map(([v, l]) => (
            <option key={v} value={v}>{l}</option>
          ))}
        </select>
        <label htmlFor="gender" className="sr-only">Gender</label>
        <select id="gender" name="gender" defaultValue={f.gender ?? ""} className={field}>
          <option value="">Men and women</option>
          <option value="FEMALE">Women</option>
          <option value="MALE">Men</option>
        </select>
        <label htmlFor="kind" className="sr-only">Real or demo members</label>
        <select id="kind" name="kind" defaultValue={f.kind ?? ""} className={field}>
          <option value="">Real and demo</option>
          <option value="real">Real members only</option>
          <option value="demo">Demo members only</option>
        </select>
        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          Joined from <input type="date" name="from" defaultValue={f.from ?? ""} className={field} />
        </label>
        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          to <input type="date" name="to" defaultValue={f.to ?? ""} className={field} />
        </label>
        <button type="submit" className="inline-flex h-11 items-center gap-2 rounded-full bg-primary px-6 text-sm font-semibold text-primary-foreground hover:bg-maroon-deep">
          <SearchIcon className="size-4" aria-hidden="true" /> Search
        </button>
      </form>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground" role="status">{nf.format(r.total)} member{r.total === 1 ? "" : "s"}</p>
        {isSuperAdmin(admin.role) ? (
          <a href={`/api/v1/admin/users/export${query ? `?${query}` : ""}`} download className="inline-flex h-11 items-center gap-2 rounded-full border bg-card px-6 text-sm font-semibold text-primary hover:border-gold/60">
            <DownloadIcon className="size-4" aria-hidden="true" /> Download full details (Excel / CSV)
          </a>
        ) : null}
      </div>
      <div className="overflow-x-auto rounded-2xl border bg-card">
        <table className="w-full min-w-[60rem] text-left text-sm">
          <thead>
            <tr className="border-b bg-secondary/60">
              <th scope="col" className="px-4 py-3 font-semibold">Member</th>
              <th scope="col" className="px-4 py-3 font-semibold">Mobile</th>
              <th scope="col" className="px-4 py-3 font-semibold">Details</th>
              <th scope="col" className="px-4 py-3 font-semibold">Profile</th>
              <th scope="col" className="px-4 py-3 font-semibold">Account</th>
              <th scope="col" className="px-4 py-3 font-semibold">Joined / last login</th>
            </tr>
          </thead>
          <tbody>
            {r.items.map((m) => (
              <tr key={m.id} className="border-b last:border-0">
                <td className="px-4 py-3">
                  <Link href={`/admin/users/${m.id}`} className="flex items-center gap-3 hover:underline">
                    <AdminPhoto id={m.photoId} alt={m.name ? `Photo of ${m.name}` : "Member photo"} className="size-10 rounded-full" sizes="40px" />
                    <span className="min-w-0">
                      <span className="block font-medium">
                        {m.name ?? "—"}
                        {m.paid ? <span className="ml-2 rounded-full bg-gold/25 px-2 py-0.5 text-[0.65rem] font-semibold">Paid</span> : null}
                        {m.isDemo ? <span className="ml-2 rounded-full bg-muted px-2 py-0.5 text-[0.65rem] font-semibold">Demo</span> : null}
                      </span>
                      <span className="block text-xs text-muted-foreground">{m.email}</span>
                    </span>
                  </Link>
                </td>
                <td className="px-4 py-3 whitespace-nowrap">
                  {m.phone ?? "—"}
                  {m.phone ? <span className="block text-xs text-muted-foreground">{m.phoneVerified ? "Verified" : "Not verified"}</span> : null}
                </td>
                <td className="px-4 py-3 text-foreground/80">
                  {m.gender && m.dateOfBirth ? `${m.gender === "FEMALE" ? "Woman" : "Man"}, ${ageFrom(new Date(m.dateOfBirth))}` : "—"}
                  {m.city ? <span className="block text-xs text-muted-foreground">{m.city}</span> : null}
                </td>
                <td className="px-4 py-3">
                  {m.profileStatus ? <StatusBadge status={m.profileStatus} /> : "—"}
                  {m.profileCode ? <span className="mt-1 block text-xs text-muted-foreground">{m.profileCode}</span> : null}
                </td>
                <td className="px-4 py-3 text-foreground/80">{ACCOUNT_STATUS[m.status] ?? m.status}</td>
                <td className="px-4 py-3 text-foreground/80">
                  {formatDate(m.createdAt)}
                  <span className="block text-xs text-muted-foreground">{m.lastLoginAt ? formatDate(m.lastLoginAt) : "Never logged in"}</span>
                </td>
              </tr>
            ))}
            {r.items.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-muted-foreground">No members match.</td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
      <Pagination basePath="/admin/users" params={filters} page={r.page} pageCount={r.pageCount} total={r.total} />
    </>
  );
}

export default function AdminUsersPage(props: PageProps<"/admin/users">) {
  return (
    <>
      <div>
        <h1 className="text-4xl font-semibold">Members</h1>
        <p className="mt-1 text-sm text-muted-foreground">Search by name, email, mobile number or profile ID. Open a member to hide, block, warn or delete.</p>
      </div>
      <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-muted" aria-hidden="true" />}>
        <Results searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}
