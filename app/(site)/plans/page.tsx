import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { CheckIcon, MinusIcon } from "lucide-react";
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
  ["Reply to messages from paid members", true, true],
  ["See how many members viewed your profile", true, true],
  ["Send interests to members", false, true],
  ["Start conversations with accepted matches", false, true],
  ["See who viewed your profile", false, true],
  ["View phone number and email (within plan limit)", false, true],
];

const RENEW_RULES: Array<[string, string]> = [
  [
    "Renewing",
    "Buy the same plan (or one that costs the same or less) while your plan is running and it starts the day your current plan ends. You never lose days.",
  ],
  [
    "Upgrading",
    "Choose a plan that costs more and it starts on the day you pay, with its full validity and contact views. Your old plan ends that day: its remaining days and contact views are not carried over, but contacts you have already viewed stay visible.",
  ],
  [
    "Reminders",
    "We remind you by email and in your notifications 7 days before your plan ends, and again when it ends. Your profile stays live after a plan ends.",
  ],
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
                  <td className="px-5 py-3.5 text-center">
                    {free ? <CheckIcon className="mx-auto size-4 text-primary" aria-label="Included" /> : <MinusIcon className="mx-auto size-4 text-muted-foreground/50" aria-label="Not included" />}
                  </td>
                  <td className="px-5 py-3.5 text-center">
                    {paid ? <CheckIcon className="mx-auto size-4 text-primary" aria-label="Included" /> : <MinusIcon className="mx-auto size-4 text-muted-foreground/50" aria-label="Not included" />}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <section aria-labelledby="renew-title" className="mt-12">
          <h2 id="renew-title" className="text-center text-3xl font-semibold">Renewing and upgrading</h2>
          <ol className="mt-6 grid gap-4 sm:grid-cols-3">
            {RENEW_RULES.map(([title, text], i) => (
              <li key={title} className="rounded-2xl border bg-card p-5">
                <span className="flex size-9 items-center justify-center rounded-full bg-gold/15 font-heading text-lg font-semibold text-primary ring-1 ring-gold/40">
                  {i + 1}
                </span>
                <h3 className="mt-3 text-xl font-semibold">{title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{text}</p>
              </li>
            ))}
          </ol>
        </section>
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
