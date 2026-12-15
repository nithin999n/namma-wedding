import { QuoteIcon } from "lucide-react";
import { SectionHeading } from "@/components/landing/section-heading";
import { RevealGroup, RevealItem } from "@/components/site/reveal";

/**
 * SAMPLE stories, so the layout can be reviewed. The section is hidden while
 * `siteFlags.showSuccessStories` (src/lib/site.ts) is false. To publish it,
 * replace these with real couples' stories (only with their written
 * permission), remove the "Sample story" badge, then turn the flag on.
 * Do not use photos without consent; the monogram illustration needs none.
 */
const STORIES = [
  {
    initials: ["A", "K"],
    names: "Ananya & Karthik",
    place: "Mysuru · Bengaluru",
    quote:
      "Our parents shortlisted each other's profiles first. One family visit later, we knew. Keeping our numbers private until we were ready made our families feel safe from day one.",
  },
  {
    initials: ["S", "P"],
    names: "Sneha & Pradeep",
    place: "Hubballi · Pune",
    quote:
      "Being able to search by mother tongue and community, while living outside Karnataka, is what brought us together.",
  },
  {
    initials: ["D", "V"],
    names: "Divya & Vinay",
    place: "Mangaluru · Udupi",
    quote:
      "We liked that our contact details stayed private until we were ready. Everything moved at a pace our families were comfortable with.",
  },
];

function Monogram({ initials }: { initials: string[] }) {
  return (
    <svg viewBox="0 0 120 64" className="h-14 w-auto" role="img" aria-label="Couple monogram illustration">
      <circle cx="42" cy="32" r="26" fill="none" stroke="var(--gold)" strokeWidth="2.5" />
      <circle cx="78" cy="32" r="26" fill="none" stroke="var(--primary)" strokeWidth="2.5" />
      <text x="42" y="40" textAnchor="middle" fontFamily="var(--font-display)" fontSize="24" fontWeight="600" fill="var(--primary)">
        {initials[0]}
      </text>
      <text x="78" y="40" textAnchor="middle" fontFamily="var(--font-display)" fontSize="24" fontWeight="600" fill="var(--primary)">
        {initials[1]}
      </text>
    </svg>
  );
}

export function Stories() {
  return (
    <section id="stories" aria-labelledby="stories-title" className="scroll-mt-20 py-24 sm:py-28">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <SectionHeading
          id="stories-title"
          eyebrow="Success stories"
          title="Matches made with blessings"
          intro="Every marriage begins with two families saying yes. Here is what that journey can look like."
        />
        <RevealGroup className="mt-14 grid gap-6 md:grid-cols-3">
          {STORIES.map((s) => (
            <RevealItem as="article" key={s.names} className="relative flex flex-col rounded-2xl border bg-card p-7">
              <span className="absolute top-5 right-5 rounded-full border border-dashed border-gold px-2.5 py-0.5 text-[0.7rem] font-semibold tracking-wide text-muted-foreground uppercase">
                Sample story
              </span>
              <Monogram initials={s.initials} />
              <QuoteIcon className="mt-6 size-6 text-gold" aria-hidden="true" />
              <blockquote className="mt-3 flex-1 font-heading text-xl leading-snug text-foreground/90">
                {s.quote}
              </blockquote>
              <footer className="mt-6 border-t pt-4">
                <p className="font-semibold">{s.names}</p>
                <p className="text-sm text-muted-foreground">{s.place}</p>
              </footer>
            </RevealItem>
          ))}
        </RevealGroup>
      </div>
    </section>
  );
}
