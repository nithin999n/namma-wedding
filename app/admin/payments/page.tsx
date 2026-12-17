import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { DownloadIcon, FilterIcon } from "lucide-react";
import { MembershipsTable, PaymentsTable } from "@/components/admin/payment-tables";
import { nf } from "@/components/admin/bits";
import { Pagination } from "@/components/members/pagination";
import { formatRupees } from "@/lib/money";
import { membershipFilterSchema, parseQuery, paymentFilterSchema } from "@/lib/validation/admin";
import { requireAdminPage } from "@/server/auth/page-guard";
import { searchMembershipsForAdmin, searchPaymentsForAdmin } from "@/server/services/payment.service";

export const metadata: Metadata = { title: "Payments" };

const field = "h-11 rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40";
const label = "mb-1 block text-xs font-semibold tracking-wide text-muted-foreground uppercase";

function qs(params: Record<string, string | number | undefined>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== "") q.set(k, String(v));
  const s = q.toString();
  return s ? `?${s}` : "";
}

async function Content({ searchParams }: { searchParams: PageProps<"/admin/payments">["searchParams"] }) {
  await requireAdminPage();
  const sp = await searchParams;
  const f = parseQuery(paymentFilterSchema, sp);
  const m = parseQuery(membershipFilterSchema, sp);
  const [payments, memberships] = await Promise.all([searchPaymentsForAdmin(f), searchMembershipsForAdmin(m.mstatus, m.mpage)]);
  const filters = { from: f.from, to: f.to, status: f.status, provider: f.provider, mode: f.mode };

  return (
    <>
      <section aria-labelledby="payments-title" className="space-y-4">
        <h2 id="payments-title" className="text-3xl font-semibold">Payments</h2>
        <form method="get" className="grid gap-3 rounded-2xl border bg-card p-4 sm:grid-cols-3 lg:grid-cols-[repeat(5,minmax(0,1fr))_auto] lg:items-end">
          <div>
            <label htmlFor="from" className={label}>From</label>
            <input id="from" name="from" type="date" defaultValue={f.from ?? ""} className={`${field} w-full`} />
          </div>
          <div>
            <label htmlFor="to" className={label}>To</label>
            <input id="to" name="to" type="date" defaultValue={f.to ?? ""} className={`${field} w-full`} />
          </div>
          <div>
            <label htmlFor="status" className={label}>Status</label>
            <select id="status" name="status" defaultValue={f.status ?? ""} className={`${field} w-full`}>
              <option value="">Any</option>
              <option value="PAID">Paid</option>
              <option value="FAILED">Failed</option>
              <option value="CREATED">Started, not finished</option>
              <option value="EXPIRED">Expired</option>
            </select>
          </div>
          <div>
            <label htmlFor="provider" className={label}>Gateway</label>
            <select id="provider" name="provider" defaultValue={f.provider ?? ""} className={`${field} w-full`}>
              <option value="">Any</option>
              <option value="payu">PayU</option>
              <option value="paytm">Paytm</option>
              <option value="cashfree">Cashfree</option>
              <option value="mock">Test page (mock)</option>
            </select>
          </div>
          <div>
            <label htmlFor="mode" className={label}>Money</label>
            <select id="mode" name="mode" defaultValue={f.mode ?? ""} className={`${field} w-full`}>
              <option value="">Real and test</option>
              <option value="real">Real payments only</option>
              <option value="test">Test payments only</option>
            </select>
          </div>
          <button type="submit" className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-primary px-6 text-sm font-semibold text-primary-foreground hover:bg-maroon-deep">
            <FilterIcon className="size-4" aria-hidden="true" /> Filter
          </button>
        </form>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground" role="status">
            {nf.format(payments.total)} order{payments.total === 1 ? "" : "s"} · {formatRupees(payments.receivedPaise)} received (real payments only). Dates in IST.
          </p>
          <a
            href={`/api/v1/admin/payments/export${qs(filters)}`}
            className="inline-flex h-10 items-center gap-2 rounded-full border px-5 text-sm font-semibold text-primary hover:border-gold"
          >
            <DownloadIcon className="size-4" aria-hidden="true" /> Export CSV
          </a>
        </div>
        <PaymentsTable rows={payments.items} />
        <Pagination basePath="/admin/payments" params={{ ...filters, mstatus: m.mstatus }} page={payments.page} pageCount={payments.pageCount} total={payments.total} />
      </section>

      <section id="memberships" aria-labelledby="memberships-title" className="scroll-mt-32 space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="memberships-title" className="text-3xl font-semibold">Memberships</h2>
            <p className="text-sm text-muted-foreground">
              {m.mstatus === "ended" ? "Expired or cancelled, latest first." : "Running now or starting later (renewals), ending soonest first."}{" "}
              {nf.format(memberships.total)} in total.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href={`/admin/payments${qs({ ...filters, mstatus: "running" })}#memberships`} aria-current={m.mstatus !== "ended" ? "true" : undefined} className="inline-flex h-10 items-center rounded-full border px-4 text-sm font-semibold aria-[current]:bg-primary aria-[current]:text-primary-foreground">
              Running
            </Link>
            <Link href={`/admin/payments${qs({ ...filters, mstatus: "ended" })}#memberships`} aria-current={m.mstatus === "ended" ? "true" : undefined} className="inline-flex h-10 items-center rounded-full border px-4 text-sm font-semibold aria-[current]:bg-primary aria-[current]:text-primary-foreground">
              Ended
            </Link>
            <a href={`/api/v1/admin/memberships/export${qs({ mstatus: m.mstatus })}`} className="inline-flex h-10 items-center gap-2 rounded-full border px-5 text-sm font-semibold text-primary hover:border-gold">
              <DownloadIcon className="size-4" aria-hidden="true" /> Export CSV
            </a>
          </div>
        </div>
        <MembershipsTable rows={memberships.items} />
        {memberships.pageCount > 1 ? (
          <nav aria-label="Membership pages" className="flex justify-between text-sm font-semibold">
            {memberships.page > 1 ? (
              <Link href={`/admin/payments${qs({ ...filters, page: f.page > 1 ? f.page : undefined, mstatus: m.mstatus, mpage: memberships.page - 1 })}#memberships`} className="text-primary hover:underline">← Previous</Link>
            ) : <span />}
            <span className="text-muted-foreground">Page {memberships.page} of {memberships.pageCount}</span>
            {memberships.page < memberships.pageCount ? (
              <Link href={`/admin/payments${qs({ ...filters, page: f.page > 1 ? f.page : undefined, mstatus: m.mstatus, mpage: memberships.page + 1 })}#memberships`} className="text-primary hover:underline">Next →</Link>
            ) : <span />}
          </nav>
        ) : null}
      </section>
    </>
  );
}

export default function AdminPaymentsPage(props: PageProps<"/admin/payments">) {
  return (
    <>
      <div>
        <h1 className="text-4xl font-semibold">Payments &amp; memberships</h1>
        <p className="mt-1 text-sm text-muted-foreground">Orders that reached a payment gateway. Test payments (mock page, PayU or Paytm test mode) moved no money.</p>
      </div>
      <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-muted" aria-hidden="true" />}>
        <Content searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}
