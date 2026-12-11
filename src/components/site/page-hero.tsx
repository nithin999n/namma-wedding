import { KasutiPattern } from "@/components/brand/kasuti-pattern";

/** Compact maroon banner used at the top of inner pages. */
export function PageHero({ eyebrow, title, intro }: { eyebrow: string; title: string; intro?: React.ReactNode }) {
  return (
    <section className="relative overflow-hidden bg-primary pt-28 pb-14 text-primary-foreground sm:pt-32 sm:pb-16">
      <KasutiPattern className="absolute inset-0 h-full w-full text-gold opacity-[0.1]" />
      <div className="relative mx-auto max-w-4xl px-5 text-center sm:px-8">
        <p className="nw-eyebrow text-gold-soft">{eyebrow}</p>
        <h1 className="mt-4 text-4xl leading-tight font-semibold text-balance sm:text-6xl">{title}</h1>
        {intro ? <p className="mx-auto mt-4 max-w-2xl text-lg text-primary-foreground/80">{intro}</p> : null}
      </div>
    </section>
  );
}
