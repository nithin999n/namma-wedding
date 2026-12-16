import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHero } from "@/components/site/page-hero";
import { PlanGrid, PlanGridSkeleton } from "@/components/landing/plans-section";
import { RefundNote } from "@/components/site/refund-note";
import { PurchaseNotice, PurchaseNoticeFallback } from "@/components/site/purchase-notice";

export const metadata: Metadata = {
  title: "Membership plans",
  description:
    "Compare Nammawedding matrimony membership plans. Start free, then upgrade to view complete profiles and contact details and to send interests. Prices in Indian rupees.",
  alternates: { canonical: "/plans" },
};

const COMPARISON: Array<[string, boolean, boolean]> = [
  ["Create a profile with up to 6 photos", true, true],
  ["Browse photos, first name, age, city and mother tongue", true, true],
  ["Shortlist profiles and receive interests", true, true],
  ["View full name and complete profile details", false, true],
  ["View family, education and horoscope details", false, true],
  ["Send interests to members", false, true],
  ["View phone number and email (within plan limit)", false, true],
];

export default function PlansPage() {
  return (
    <>
      <PageHero
        eyebrow="Membership"
        title="Choose the plan that suits your family"
        intro="All prices are in Indian rupees (₹) and are the final amount you pay. Each plan is a one-time payment for the period shown."
      />
      <section className="mx-auto max-w-7xl px-5 py-16 sm:px-8">
        <div className="mb-10">
          <Suspense fallback={<PurchaseNoticeFallback />}>
            <PurchaseNotice />
          </Suspense>
        </div>
        <h2 className="sr-only">Plans and prices</h2>
        <Suspense fallback={<PlanGridSkeleton />}>
          <PlanGrid />
        </Suspense>
        <RefundNote className="mt-8" />
      </section>

      <section aria-labelledby="compare-title" className="mx-auto max-w-4xl px-5 pb-20 sm:px-8">
        <h2 id="compare-title" className="text-center text-4xl font-semibold">Free and paid, side by side</h2>
        <div className="mt-8 overflow-x-auto rounded-2xl border bg-card">
          <table className="w-full min-w-[32rem] text-left text-sm">
            <thead>
              <tr className="border-b bg-secondary/60">
                <th scope="col" className="px-5 py-4 font-semibold">Feature</th>
                <th scope="col" className="px-5 py-4 text-center font-semibold">Free</th>
                <th scope="col" className="px-5 py-4 text-center font-semibold text-primary">Paid plans</th>
              </tr>
            </thead>
            <tbody>
              {COMPARISON.map(([feature, free, paid]) => (
                <tr key={feature} className="border-b last:border-0">
                  <th scope="row" className="px-5 py-3.5 font-normal">{feature}</th>
                  <td className="px-5 py-3.5 text-center">{free ? "✓" : <span className="text-muted-foreground">—</span>}</td>
                  <td className="px-5 py-3.5 text-center text-primary">{paid ? "✓" : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-10 space-y-3 rounded-2xl border border-gold/40 bg-secondary/50 p-6 text-sm leading-relaxed text-muted-foreground">
          <p>
            <strong className="text-foreground">How to buy:</strong> register for free and verify your email, then
            choose a plan. You can buy before your profile is finished. Payments are processed
            securely by our payment gateway partner using UPI, cards, net banking or wallets, and your membership is
            activated as soon as the payment is confirmed.
          </p>
          <p>
            <strong className="text-foreground">Being found by others:</strong> complete your profile and publish it. It
            appears in search and matches straight away. Our team monitors profiles and acts quickly on reports.
          </p>
          <p>
            Please read our <Link href="/refund-policy" className="font-medium text-primary underline">Refund &amp; Cancellation Policy</Link>,{" "}
            <Link href="/shipping-policy" className="font-medium text-primary underline">Shipping &amp; Delivery Policy</Link>{" "}
            and <Link href="/terms" className="font-medium text-primary underline">Terms of Use</Link> before purchasing.
            Questions? <Link href="/contact" className="font-medium text-primary underline">Contact us</Link>.
          </p>
        </div>
      </section>
    </>
  );
}
