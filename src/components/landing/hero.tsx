import Link from "next/link";
import { ArrowDownIcon, ShieldCheckIcon } from "lucide-react";
import { KasutiPattern } from "@/components/brand/kasuti-pattern";
import { Rangoli } from "@/components/brand/rangoli";
import { QuickSearch } from "@/components/landing/quick-search";

export function Hero() {
  return (
    <section className="relative isolate overflow-hidden bg-primary text-primary-foreground">
      {/* Animated backdrop: drifting Kasuti stitches, two slowly turning rangoli and a silk sheen. CSS only. */}
      <div aria-hidden="true" className="absolute inset-0 -z-10">
        <KasutiPattern className="nw-drift absolute -inset-14 h-[calc(100%+7rem)] w-[calc(100%+7rem)] text-gold opacity-[0.13]" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_80%_70%_at_20%_10%,transparent_0%,var(--maroon-deep)_80%)]" />
        <Rangoli className="nw-spin-slow absolute -top-40 -right-40 size-[38rem] text-gold opacity-25 sm:-right-24 lg:top-auto lg:-right-48 lg:-bottom-56 lg:size-[52rem]" />
        <Rangoli className="nw-spin-rev absolute -bottom-28 -left-28 size-72 text-gold-soft opacity-15" />
        <div className="nw-sheen absolute inset-y-0 left-0 w-[250%] bg-[linear-gradient(115deg,transparent_35%,rgba(233,214,168,0.10)_50%,transparent_65%)]" />
      </div>

      <div className="mx-auto grid max-w-7xl items-center gap-12 px-5 pt-28 pb-20 sm:px-8 lg:min-h-[44rem] lg:grid-cols-[1.15fr_1fr] lg:gap-16 lg:pt-32 lg:pb-24">
        <div className="space-y-7">
          <p className="nw-rise inline-flex items-center gap-2 rounded-full border border-gold/40 bg-white/5 px-4 py-1.5 text-sm text-gold-soft">
            <span lang="kn" className="font-heading text-base">ನಮ್ಮ ಮದುವೆ</span>
            <span aria-hidden="true" className="text-gold/60">•</span>
            Rooted in Karnataka
          </p>
          <h1 className="text-[2.75rem] leading-[1.02] font-semibold text-balance sm:text-6xl lg:text-7xl">
            Find your life partner,{" "}
            <span className="bg-[linear-gradient(100deg,var(--gold-soft),var(--gold)_45%,#f4e3b5_70%,var(--gold))] bg-clip-text text-transparent">
              the Namma way.
            </span>
          </h1>
          {/* Not animated: on phones this paragraph is the largest text, so it must paint at once (LCP). */}
          <p className="max-w-xl text-lg leading-relaxed text-primary-foreground/80">
            A matrimony platform for Kannadiga families and everyone who shares our values. Every profile is checked by
            our team before it goes live, and your phone number and email are never shown publicly.
          </p>
          <div className="nw-rise flex flex-wrap items-center gap-x-6 gap-y-3 [animation-delay:220ms]">
            <Link
              href="/register"
              className="inline-flex h-12 items-center rounded-full bg-gold px-7 text-sm font-semibold text-accent-foreground transition-colors hover:bg-gold-soft"
            >
              Create a free profile
            </Link>
            <Link href="#how-it-works" className="group inline-flex items-center gap-2 text-sm font-semibold text-gold-soft">
              See how it works
              <ArrowDownIcon className="size-4 transition-transform group-hover:translate-y-0.5" aria-hidden="true" />
            </Link>
          </div>
          <p className="nw-rise flex items-center gap-2 text-sm text-primary-foreground/70 [animation-delay:300ms]">
            <ShieldCheckIcon className="size-4 text-gold" aria-hidden="true" />
            Email-verified members · Profiles monitored by our team · Secure payments
          </p>
        </div>

        <div className="nw-rise [animation-delay:200ms] lg:justify-self-end lg:[width:min(100%,28rem)]">
          <QuickSearch />
        </div>
      </div>

      {/* Scalloped temple-border edge into the next section */}
      <svg aria-hidden="true" viewBox="0 0 1440 40" preserveAspectRatio="none" className="absolute -bottom-px left-0 h-6 w-full text-background sm:h-10">
        <path
          fill="currentColor"
          d="M0 40V22c15 0 15-18 30-18s15 18 30 18c15 0 15-18 30-18s15 18 30 18c15 0 15-18 30-18s15 18 30 18c15 0 15-18 30-18s15 18 30 18c15 0 15-18 30-18s15 18 30 18c15 0 15-18 30-18s15 18 30 18c15 0 15-18 30-18s15 18 30 18c15 0 15-18 30-18s15 18 30 18c15 0 15-18 30-18s15 18 30 18c15 0 15-18 30-18s15 18 30 18c15 0 15-18 30-18s15 18 30 18c15 0 15-18 30-18s15 18 30 18c15 0 15-18 30-18s15 18 30 18c15 0 15-18 30-18s15 18 30 18c15 0 15-18 30-18s15 18 30 18c15 0 15-18 30-18s15 18 30 18c15 0 15-18 30-18s15 18 30 18c15 0 15-18 30-18s15 18 30 18c15 0 15-18 30-18s15 18 30 18c15 0 15-18 30-18s15 18 30 18c15 0 15-18 30-18s15 18 30 18c15 0 15-18 30-18s15 18 30 18c15 0 15-18 30-18s15 18 30 18c15 0 15-18 30-18s15 18 30 18V40z"
        />
      </svg>
    </section>
  );
}
