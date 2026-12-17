import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeftIcon, CheckIcon, FlaskConicalIcon } from "lucide-react";
import { AccountPageHeading } from "@/components/account/section-page";
import { formatDate } from "@/components/account/bits";
import { PurchaseNotice } from "@/components/site/purchase-notice";
import { RefundNote } from "@/components/site/refund-note";
import { PayButton } from "@/components/checkout/pay-button";
import { formatRupees } from "@/lib/money";
import { requireMemberPage } from "@/server/auth/page-guard";
import { formatDuration, getActivePlans } from "@/server/services/plan.service";
import { getActiveSubscription, getPurchaseEligibility } from "@/server/services/membership.service";
import { previewPurchase } from "@/server/services/payment.service";
import { gatewayLabel, isMockGateway, isTestGateway, paymentsEnabled, testPricePaise } from "@/server/providers/payment";

export const metadata: Metadata = { title: "Checkout" };

async function Checkout({ searchParams }: { searchParams: PageProps<"/checkout">["searchParams"] }) {
  const auth = await requireMemberPage();
  const code = (await searchParams).plan;
  const plans = await getActivePlans();
  const plan = plans.find((p) => p.code === (typeof code === "string" ? code.toUpperCase() : ""));
  if (!plan) redirect("/plans");

  const [eligibility, current, timing] = await Promise.all([
    getPurchaseEligibility(auth),
    getActiveSubscription(auth.id),
    previewPurchase(auth.id, plan.code),
  ]);
  const open = paymentsEnabled();
  // TEST_PRICE_RUPEES (testing only): the member is charged this instead of the plan price.
  const charge = testPricePaise() ?? plan.pricePaise;
  const gateway = gatewayLabel();

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]">
      <section aria-labelledby="plan-title" className="space-y-5 rounded-2xl border bg-card p-6 sm:p-8">
        <div>
          <p className="text-xs font-semibold tracking-[0.16em] text-muted-foreground uppercase">Your plan</p>
          <h2 id="plan-title" className="text-3xl font-semibold">{plan.name}</h2>
          {plan.description ? <p className="mt-1 text-sm text-muted-foreground">{plan.description}</p> : null}
        </div>
        <ul className="space-y-2 text-sm">
          {[
            `${formatDuration(plan.durationDays)} of paid membership`,
            `View up to ${plan.contactViewLimit} contact numbers`,
            ...(plan.unlimitedForAccepted ? ["Unlimited contacts for members who accept your interest"] : []),
            "Full profiles, family and horoscope details",
            "Send unlimited interests and start conversations",
            "See who viewed your profile",
            ...(plan.highlightProfile ? ["Your profile shown first in search, with a gold badge"] : []),
            ...(plan.letMatchesContact ? ["Members can see your contact details without using their views"] : []),
            ...(plan.privateBrowsing ? ["Private browsing: your visits are not shown to anyone"] : []),
          ].map((t) => (
            <li key={t} className="flex gap-2.5">
              <CheckIcon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" /> {t}
            </li>
          ))}
        </ul>
        {current && timing.mode === "UPGRADE" ? (
          <p className="rounded-xl border border-gold/50 bg-gold/10 p-4 text-sm">
            <strong>Upgrade:</strong> {plan.name} starts on the day you pay and replaces your <strong>{current.planName}</strong> plan
            (valid until {formatDate(current.endsAt)}). The days and contact views left on {current.planName} end then; contacts you
            have already viewed stay visible.
          </p>
        ) : current && timing.mode === "RENEWAL" ? (
          <p className="rounded-xl bg-secondary/70 p-4 text-sm">
            <strong>Renewal:</strong> you have <strong>{current.planName}</strong> until {formatDate(current.endsAt)}. {plan.name} starts on{" "}
            {formatDate(timing.startsAt)}, when your current plan{timing.startsAt.getTime() > current.endsAt.getTime() ? "s end" : " ends"}, so
            you do not lose any days.
          </p>
        ) : null}
        <Link href="/plans" className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
          <ArrowLeftIcon className="size-4" aria-hidden="true" /> Choose a different plan
        </Link>
      </section>

      <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
        <div className="space-y-4 rounded-2xl border-2 border-gold/60 bg-card p-6">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-sm text-muted-foreground">Total to pay</span>
            <span className="font-heading text-4xl font-semibold">{formatRupees(charge)}</span>
          </div>
          {charge !== plan.pricePaise ? (
            <p className="rounded-xl border border-dashed border-destructive/60 p-3 text-xs font-medium">
              Test price: {formatRupees(charge)} is charged instead of {formatRupees(plan.pricePaise)} while the site is being tested.
            </p>
          ) : null}
          <p className="text-xs text-muted-foreground">Final price, no hidden charges.</p>
          {!eligibility.canPurchase ? (
            <PurchaseNotice />
          ) : !open ? (
            <p className="rounded-xl bg-secondary/70 p-4 text-sm">Online payments are opening soon. Please check back in a few days.</p>
          ) : (
            <>
              {isTestGateway() ? (
                <p className="flex items-start gap-2 rounded-xl border border-dashed border-gold p-3 text-xs text-foreground/80">
                  <FlaskConicalIcon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                  {isMockGateway()
                    ? "Test mode: the next page simulates a payment. No money is charged."
                    : `Test mode: ${gateway}'s test page opens. Pay with a ${gateway} test card, UPI ID or wallet. No money is charged.`}
                </p>
              ) : null}
              <PayButton planCode={plan.code} label={`Pay ${formatRupees(charge)}`} />
              {!isMockGateway() ? (
                <p className="text-center text-xs text-muted-foreground">You will pay securely on {gateway} (UPI, cards, net banking or wallets).</p>
              ) : null}
            </>
          )}
          <RefundNote className="text-left text-xs" />
        </div>
        {eligibility.canPurchase && eligibility.profileIncomplete ? <PurchaseNotice /> : null}
      </aside>
    </div>
  );
}

export default function CheckoutPage(props: PageProps<"/checkout">) {
  return (
    <>
      <AccountPageHeading eyebrow="Checkout" title="Confirm your membership" />
      <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-muted" aria-hidden="true" />}>
        <Checkout searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}
