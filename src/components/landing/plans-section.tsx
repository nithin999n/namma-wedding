import Link from "next/link";
import { ArrowRightIcon, BadgeCheckIcon } from "lucide-react";
import { SectionHeading } from "@/components/landing/section-heading";
import { PlanCard } from "@/components/site/plan-card";
import { RevealGroup, RevealItem } from "@/components/site/reveal";
import { getActivePlans } from "@/server/services/plan.service";

/** Swipeable row on phones (cards snap into place), a grid from 768px up. */
const TRACK =
  "-mx-5 flex snap-x snap-mandatory scroll-px-5 gap-4 overflow-x-auto px-5 pt-5 pb-6 [scrollbar-width:none] sm:-mx-8 sm:scroll-px-8 sm:px-8 md:mx-0 md:grid md:grid-cols-2 md:gap-6 md:overflow-visible md:px-0 md:pb-0 lg:grid-cols-3 [&::-webkit-scrollbar]:hidden";
const SLOT = "w-[84%] max-w-[22rem] shrink-0 snap-center sm:w-[60%] md:w-auto md:max-w-none";

/** Shown next to the prices: the business is not GST-registered, so the plan price is the full amount. */
function FinalPriceNote() {
  return (
    <p className="flex items-center justify-center gap-2 text-center text-sm font-medium text-foreground/80">
      <BadgeCheckIcon className="size-4 shrink-0 text-primary" aria-hidden="true" />
      Final price, no hidden charges
    </p>
  );
}

export async function PlanGrid() {
  const plans = await getActivePlans();
  return (
    <div>
      <FinalPriceNote />
      <RevealGroup className={`mt-6 ${TRACK}`}>
        {plans.map((p) => (
          <RevealItem key={p.id} className={SLOT}>
            <PlanCard plan={p} />
          </RevealItem>
        ))}
      </RevealGroup>
      <p className="text-center text-xs text-muted-foreground md:hidden" aria-hidden="true">
        Swipe to see all {plans.length} plans →
      </p>
    </div>
  );
}

export function PlanGridSkeleton() {
  return (
    <div aria-hidden="true">
      <div className="mx-auto h-5 w-56 animate-pulse rounded bg-muted" />
      <div className={`mt-6 ${TRACK}`}>
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} className={`${SLOT} h-[36rem] animate-pulse rounded-2xl bg-muted`} />
        ))}
      </div>
    </div>
  );
}

export function PlansSection({ children }: { children: React.ReactNode }) {
  return (
    <section id="plans" aria-labelledby="plans-title" className="scroll-mt-20 bg-secondary/60 py-24 sm:py-28">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <SectionHeading
          id="plans-title"
          eyebrow="Membership"
          title="Start free. Upgrade when you are ready."
          intro="Paid membership unlocks complete profiles, horoscope and family details, contact details and sending interests."
        />
        <div className="mt-14">{children}</div>
        <p className="mt-10 text-center">
          <Link href="/plans" className="group inline-flex items-center gap-2 font-semibold text-primary">
            Compare plans in detail
            <ArrowRightIcon className="size-4 transition-transform group-hover:translate-x-1" aria-hidden="true" />
          </Link>
        </p>
      </div>
    </section>
  );
}
