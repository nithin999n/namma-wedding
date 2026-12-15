import Link from "next/link";
import { ArrowRightIcon } from "lucide-react";
import { Reveal } from "@/components/site/reveal";
import { PreviewCard } from "@/components/showcase/preview-card";
import { CarouselButtons } from "@/components/showcase/carousel-buttons";
import { recentlyJoined } from "@/server/services/showcase.service";

const TRACK_ID = "recently-joined-track";

/**
 * Home page "Recently joined": public previews of members who opted in, newest first, brides and grooms mixed.
 * Hidden entirely when nobody has opted in yet.
 */
export async function RecentlyJoined() {
  const people = await recentlyJoined();
  if (people.length === 0) return null;
  return (
    <section aria-labelledby="recent-title" className="bg-background py-20 sm:py-24">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <Reveal className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-2xl space-y-3">
            <p className="nw-eyebrow">Recently joined</p>
            <h2 id="recent-title" className="text-4xl leading-tight font-semibold text-balance sm:text-5xl">
              New members looking for their match
            </h2>
            <p className="text-lg text-muted-foreground">
              A preview of members who chose to be shown to visitors. Register free to see full profiles.
            </p>
          </div>
          <CarouselButtons trackId={TRACK_ID} />
        </Reveal>
        <ul
          id={TRACK_ID}
          aria-label="Recently joined members"
          className="-mx-5 mt-8 flex snap-x snap-mandatory scroll-px-5 gap-4 overflow-x-auto px-5 pt-1 pb-6 [scrollbar-width:none] sm:-mx-8 sm:scroll-px-8 sm:px-8 [&::-webkit-scrollbar]:hidden"
        >
          {people.map((p) => (
            <li key={p.profileCode} className="w-[46%] shrink-0 snap-start sm:w-[31%] md:w-[23%] lg:w-[18.5%]">
              <PreviewCard p={p} />
            </li>
          ))}
        </ul>
        <div className="mt-2 text-center">
          <Link
            href="/browse"
            className="group inline-flex h-12 items-center gap-2 rounded-full border border-primary px-6 text-sm font-semibold text-primary transition-colors hover:bg-primary hover:text-primary-foreground"
          >
            Browse profiles
            <ArrowRightIcon className="size-4 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  );
}
