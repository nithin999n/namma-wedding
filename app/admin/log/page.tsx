import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { z } from "zod";
import { nf } from "@/components/admin/bits";
import { Pagination } from "@/components/members/pagination";
import { parseQuery } from "@/lib/validation/admin";
import { requireAdminPage } from "@/server/auth/page-guard";
import { ADMIN_ACTIONS, listAdminActions } from "@/server/services/admin-log.service";

export const metadata: Metadata = { title: "Action log" };

const schema = z.object({
  page: z.coerce.number().int().min(1).max(10_000).catch(1).default(1),
  action: z.string().max(40).optional().catch(undefined),
});

const dateTime = (iso: string) => new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(new Date(iso));

async function Log({ searchParams }: { searchParams: PageProps<"/admin/log">["searchParams"] }) {
  await requireAdminPage();
  const f = parseQuery(schema, await searchParams);
  const r = await listAdminActions({ page: f.page, action: f.action });
  return (
    <>
      <form method="get" className="flex flex-wrap items-end gap-3 rounded-2xl border bg-card p-4">
        <div>
          <label htmlFor="action" className="mb-1 block text-xs font-semibold tracking-wide text-muted-foreground uppercase">Action</label>
          <select id="action" name="action" defaultValue={f.action ?? ""} className="h-11 rounded-lg border border-input bg-background px-3 text-sm">
            <option value="">All actions</option>
            {Object.entries(ADMIN_ACTIONS).map(([k, l]) => (
              <option key={k} value={k}>{l}</option>
            ))}
          </select>
        </div>
        <button type="submit" className="h-11 rounded-full bg-primary px-6 text-sm font-semibold text-primary-foreground hover:bg-maroon-deep">Show</button>
        <p className="ml-auto text-sm text-muted-foreground" role="status">{nf.format(r.total)} entr{r.total === 1 ? "y" : "ies"}</p>
      </form>
      <div className="overflow-x-auto rounded-2xl border bg-card">
        <table className="w-full min-w-[48rem] text-left text-sm">
          <thead>
            <tr className="border-b bg-secondary/60">
              <th scope="col" className="px-4 py-3 font-semibold">When (IST)</th>
              <th scope="col" className="px-4 py-3 font-semibold">Admin</th>
              <th scope="col" className="px-4 py-3 font-semibold">Action</th>
              <th scope="col" className="px-4 py-3 font-semibold">On</th>
              <th scope="col" className="px-4 py-3 font-semibold">Details</th>
            </tr>
          </thead>
          <tbody>
            {r.items.map((e) => (
              <tr key={e.id} className="border-b align-top last:border-0">
                <td className="px-4 py-3 whitespace-nowrap">{dateTime(e.createdAt)}</td>
                <td className="px-4 py-3">{e.adminEmail}</td>
                <td className="px-4 py-3 font-semibold">{e.actionLabel}</td>
                <td className="px-4 py-3">
                  {e.targetUserId ? (
                    <Link href={`/admin/users/${e.targetUserId}`} className="text-primary hover:underline">
                      {e.targetProfileCode ?? e.targetEmail ?? "Member"}
                    </Link>
                  ) : null}
                  {e.targetLabel && e.targetLabel !== e.targetProfileCode ? <span className="block text-xs text-muted-foreground">{e.targetLabel}</span> : null}
                </td>
                <td className="px-4 py-3 text-foreground/80">{e.detail ?? "—"}</td>
              </tr>
            ))}
            {r.items.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-muted-foreground">Nothing recorded yet.</td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
      <Pagination basePath="/admin/log" params={{ action: f.action }} page={r.page} pageCount={r.pageCount} total={r.total} />
    </>
  );
}

export default function AdminLogPage(props: PageProps<"/admin/log">) {
  return (
    <>
      <div>
        <h1 className="text-4xl font-semibold">Action log</h1>
        <p className="mt-1 text-sm text-muted-foreground">Who did what, and when: hides, blocks, warnings, deletions, photo removals, plan edits, limit resets, member data downloads and team changes.</p>
      </div>
      <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-muted" aria-hidden="true" />}>
        <Log searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}
