import Link from "next/link";
import { CheckIcon, MinusIcon, SparklesIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatRupees } from "@/lib/money";
import { cn } from "@/lib/utils";
import { formatDuration, pricePerMonth, type PublicPlan } from "@/server/services/plan.service";

interface FeatureRow {
  label: string;
  included: boolean;
}

/**
 * The same rows on every card, so plans can be compared at a glance: what a
 * plan lacks is shown greyed out rather than left off.
 */
function featureRows(plan: PublicPlan): FeatureRow[] {
  return [
    { label: `View up to ${plan.contactViewLimit} contact numbers`, included: true },
    { label: "Unlimited contacts for accepted matches", included: plan.unlimitedForAccepted },
    { label: "Send unlimited interests and start chats", included: true },
    { label: "See who viewed your profile", included: true },
    { label: "Full profiles, family and horoscope details", included: true },
    { label: "Featured first in search, with a gold badge", included: plan.highlightProfile },
    { label: "Members see your contact free, without using views", included: plan.letMatchesContact },
    { label: "Private browsing — view profiles without being seen", included: plan.privateBrowsing },
    ...plan.features.map((label) => ({ label, included: true })),
  ];
}

export function PlanCard({ plan }: { plan: PublicPlan }) {
  const perMonth = pricePerMonth(plan);
  const featured = plan.badge !== null;

  return (
    <article
      aria-label={`${plan.name} plan`}
      className={cn(
        "relative flex h-full flex-col rounded-2xl border bg-card p-6 transition-[transform,box-shadow] duration-300 hover:-translate-y-1 sm:p-7",
        featured
          ? "border-2 border-gold shadow-[0_24px_60px_-28px_rgba(121,15,40,0.45)]"
          : "hover:shadow-[0_20px_50px_-30px_rgba(42,26,20,0.35)]",
      )}
    >
      {featured ? (
        <span className="absolute -top-3.5 left-1/2 inline-flex -translate-x-1/2 items-center gap-1 rounded-full bg-gold px-3.5 py-1 text-xs font-semibold whitespace-nowrap text-accent-foreground shadow-sm">
          <SparklesIcon className="size-3.5" aria-hidden="true" /> {plan.badge}
        </span>
      ) : null}

      <h3 className="text-2xl font-semibold">{plan.name}</h3>
      {plan.description ? <p className="mt-1 min-h-10 text-sm text-muted-foreground">{plan.description}</p> : null}

      <div className="mt-5 border-y border-dashed py-4">
        <p className="font-heading text-[2.6rem] leading-none font-semibold text-foreground lining-nums tabular-nums">
          {formatRupees(plan.pricePaise)}
        </p>
        <p className="mt-2 text-sm text-muted-foreground">for {formatDuration(plan.durationDays)}</p>
        <p className="text-sm font-semibold text-primary">
          {perMonth.exact ? "" : "about "}
          {formatRupees(perMonth.paise)} per month
        </p>
      </div>

      <ul className="mt-5 flex-1 space-y-3 text-sm">
        {featureRows(plan).map((f) => (
          <li key={f.label} className={cn("flex gap-2.5", !f.included && "text-muted-foreground line-through decoration-muted-foreground/40")}>
            {f.included ? (
              <CheckIcon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
            ) : (
              <MinusIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground/40" aria-hidden="true" />
            )}
            <span>
              {f.included ? null : <span className="sr-only">Not included: </span>}
              {f.label}
            </span>
          </li>
        ))}
      </ul>

      <Button
        asChild
        variant={featured ? "default" : "outline"}
        className="mt-7 h-11 rounded-full"
      >
        {/* Members go to checkout; visitors are sent to log in first and come back here (see proxy.ts). */}
        <Link href={`/checkout?plan=${plan.code}`}>Choose {plan.name}</Link>
      </Button>
    </article>
  );
}
