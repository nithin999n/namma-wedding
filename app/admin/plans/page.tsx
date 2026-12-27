import { Suspense } from "react";
import type { Metadata } from "next";
import { formatRupees } from "@/lib/money";
import { NewPlan, PlanEditor } from "@/components/admin/plan-editor";
import { nf } from "@/components/admin/bits";
import { requireSuperAdminPage } from "@/server/auth/page-guard";
import { listPlansForEditor } from "@/server/services/admin-plans.service";
import { formatDuration } from "@/server/services/plan.service";

export const metadata: Metadata = { title: "Plans" };

async function Plans() {
  await requireSuperAdminPage();
  const plans = await listPlansForEditor();
  return (
    <div className="space-y-4">
      <NewPlan />
      {plans.map((p) => (
        <details key={p.id} className="group rounded-2xl border bg-card">
          <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-3 p-5 [&::-webkit-details-marker]:hidden">
            <span>
              <span className="text-xl font-semibold">{p.name}</span>
              {p.badge ? <span className="ml-2 rounded-full bg-gold/20 px-2 py-0.5 text-xs font-semibold">{p.badge}</span> : null}
              {!p.isActive ? <span className="ml-2 rounded-full bg-muted px-2 py-0.5 text-xs font-semibold">Inactive</span> : null}
              <span className="block text-xs text-muted-foreground">
                {p.code} · {formatDuration(p.durationDays)} · {p.contactViewLimit} contacts · {nf.format(p.activeMembers)} active member{p.activeMembers === 1 ? "" : "s"} · {nf.format(p.orders)} order{p.orders === 1 ? "" : "s"}
              </span>
            </span>
            <span className="flex items-center gap-3">
              <span className="font-heading text-2xl font-semibold">{formatRupees(p.pricePaise)}</span>
              <span className="text-sm font-semibold text-primary group-open:hidden">Edit</span>
              <span className="hidden text-sm font-semibold text-primary group-open:inline">Close</span>
            </span>
          </summary>
          <div className="border-t p-5">
            <PlanEditor
              initial={{
                id: p.id,
                code: p.code,
                name: p.name,
                description: p.description ?? "",
                priceRupees: String(p.pricePaise / 100),
                durationDays: String(p.durationDays),
                contactViewLimit: String(p.contactViewLimit),
                features: p.features.join("\n"),
                badge: p.badge ?? "",
                isActive: p.isActive,
                sortOrder: String(p.sortOrder),
                unlimitedForAccepted: p.unlimitedForAccepted,
                highlightProfile: p.highlightProfile,
                letMatchesContact: p.letMatchesContact,
                privateBrowsing: p.privateBrowsing,
              }}
            />
          </div>
        </details>
      ))}
    </div>
  );
}

export default function AdminPlansPage() {
  return (
    <>
      <div>
        <h1 className="text-4xl font-semibold">Membership plans</h1>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
          Prices are the real, final price (there are no &ldquo;was&rdquo; prices or fake discounts). Changes show on the plans page at once.
          Members who already bought a plan keep exactly what they paid for. To retire a plan, make it inactive rather than changing it.
        </p>
      </div>
      <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-muted" aria-hidden="true" />}>
        <Plans />
      </Suspense>
    </>
  );
}
