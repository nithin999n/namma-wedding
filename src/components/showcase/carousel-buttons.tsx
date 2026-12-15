"use client";

import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";

/** Previous / next buttons for a scroll-snap row (the row itself also swipes and scrolls by keyboard). */
export function CarouselButtons({ trackId }: { trackId: string }) {
  const scroll = (dir: 1 | -1) => {
    const track = document.getElementById(trackId);
    if (!track) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    track.scrollBy({ left: dir * track.clientWidth * 0.85, behavior: reduce ? "auto" : "smooth" });
  };
  const btn =
    "flex size-11 items-center justify-center rounded-full border border-gold/50 bg-card text-primary transition-colors hover:border-gold hover:bg-gold/10 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none";
  return (
    <div className="hidden gap-2 sm:flex">
      <button type="button" className={btn} onClick={() => scroll(-1)} aria-controls={trackId} aria-label="Previous profiles">
        <ChevronLeftIcon className="size-5" aria-hidden="true" />
      </button>
      <button type="button" className={btn} onClick={() => scroll(1)} aria-controls={trackId} aria-label="More profiles">
        <ChevronRightIcon className="size-5" aria-hidden="true" />
      </button>
    </div>
  );
}
