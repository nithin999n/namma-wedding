import Link from "next/link";
import { Rangoli } from "@/components/brand/rangoli";
import { Reveal } from "@/components/site/reveal";

export function ClosingCta() {
  return (
    <section className="px-5 pb-24 sm:px-8">
      <Reveal className="relative mx-auto max-w-6xl overflow-hidden rounded-3xl bg-[linear-gradient(135deg,var(--primary),var(--maroon-deep))] px-6 py-16 text-center text-primary-foreground sm:px-12">
        <Rangoli className="nw-spin-slow absolute -right-24 -bottom-24 size-80 text-gold opacity-20" />
        <Rangoli className="nw-spin-rev absolute -top-24 -left-24 size-64 text-gold opacity-15" />
        <p lang="kn" className="relative font-heading text-xl text-gold-soft">ಶುಭಸ್ಯ ಶೀಘ್ರಂ</p>
        <h2 className="relative mx-auto mt-3 max-w-2xl text-4xl leading-tight font-semibold sm:text-5xl">
          Good things should not wait. Begin your search today.
        </h2>
        <div className="relative mt-8 flex flex-wrap justify-center gap-3">
          <Link
            href="/register"
            className="inline-flex h-12 items-center rounded-full bg-gold px-7 text-sm font-semibold text-accent-foreground transition-colors hover:bg-gold-soft"
          >
            Create a free profile
          </Link>
          <Link
            href="/plans"
            className="inline-flex h-12 items-center rounded-full border border-gold/50 px-7 text-sm font-semibold text-gold-soft transition-colors hover:bg-white/10"
          >
            View membership plans
          </Link>
        </div>
      </Reveal>
    </section>
  );
}
