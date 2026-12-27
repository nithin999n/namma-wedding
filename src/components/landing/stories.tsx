import { QuoteIcon } from "lucide-react";
import { SectionHeading } from "@/components/landing/section-heading";
import { RevealGroup, RevealItem } from "@/components/site/reveal";
import { publishedStories, type PublicStory } from "@/server/services/story.service";

function Monogram({ initials }: { initials: PublicStory["initials"] }) {
  return (
    <svg viewBox="0 0 120 64" className="h-14 w-auto" role="img" aria-label="Couple monogram illustration">
      <circle cx="42" cy="32" r="26" fill="none" stroke="var(--gold)" strokeWidth="2.5" />
      <circle cx="78" cy="32" r="26" fill="none" stroke="var(--primary)" strokeWidth="2.5" />
      {initials.map((letter, i) => (
        <text key={i} x={i ? 78 : 42} y="40" textAnchor="middle" fontFamily="var(--font-display)" fontSize="24" fontWeight="600" fill="var(--primary)">
          {letter}
        </text>
      ))}
    </svg>
  );
}

/**
 * Real couples' stories: written by the members, published only with both members' consent and our team's approval,
 * and gone as soon as one of them withdraws. Hidden entirely while there are none. Never put sample stories here.
 */
export async function Stories() {
  const stories = await publishedStories();
  if (!stories.length) return null;
  return (
    <section id="stories" aria-labelledby="stories-title" className="scroll-mt-20 py-24 sm:py-28">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <SectionHeading id="stories-title" eyebrow="Success stories" title="Matches made with blessings" intro="Couples who met on Nammawedding, in their own words." />
        <RevealGroup className="mt-14 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {stories.map((s) => (
            <RevealItem as="article" key={s.id} className="flex flex-col overflow-hidden rounded-2xl border bg-card">
              {s.photoVersion !== null ? (
                // Served by our own route, which stops at once when a member withdraws: no optimiser copy is kept.
                // eslint-disable-next-line @next/next/no-img-element
                <img src={`/api/v1/public/stories/${s.id}/photo?v=${s.photoVersion}`} alt={`${s.names}`} loading="lazy" className="aspect-[4/3] w-full bg-secondary object-cover" />
              ) : null}
              <div className="flex flex-1 flex-col p-7">
                {s.photoVersion === null ? <Monogram initials={s.initials} /> : null}
                <QuoteIcon className="mt-2 size-6 text-gold" aria-hidden="true" />
                <blockquote className="mt-3 line-clamp-[12] flex-1 font-heading text-xl leading-snug break-words whitespace-pre-line text-foreground/90">{s.body}</blockquote>
                <footer className="mt-6 border-t pt-4">
                  <p className="font-semibold">{s.names}</p>
                  {s.place ? <p className="text-sm text-muted-foreground">{s.place}</p> : null}
                </footer>
              </div>
            </RevealItem>
          ))}
        </RevealGroup>
      </div>
    </section>
  );
}
