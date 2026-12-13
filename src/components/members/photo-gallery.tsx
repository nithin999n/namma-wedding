"use client";

import { useState } from "react";
import Image from "next/image";
import { ProfilePhoto } from "@/components/members/profile-photo";
import { photoUrl } from "@/lib/photo-rules";
import { cn } from "@/lib/utils";

/** The main photo, large, with the other approved photos as thumbnails underneath. */
export function PhotoGallery({ ids, name }: { ids: string[]; name: string }) {
  const [current, setCurrent] = useState(0);
  const shown = ids[current] ?? ids[0];
  if (!shown) return null;

  return (
    <div className="space-y-2">
      <div className="overflow-hidden rounded-2xl border">
        <ProfilePhoto name={name} photo={{ kind: "PHOTO", id: shown }} size="large" priority />
      </div>
      {ids.length > 1 ? (
        <ul className="grid grid-cols-6 gap-1.5" aria-label={`${name}'s photos`}>
          {ids.map((id, i) => (
            <li key={id}>
              <button
                type="button"
                onClick={() => setCurrent(i)}
                aria-label={`Show photo ${i + 1} of ${ids.length}`}
                aria-current={i === current ? "true" : undefined}
                className={cn(
                  "relative block aspect-square w-full overflow-hidden rounded-lg ring-offset-2 ring-offset-background transition-[box-shadow,opacity] outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                  i === current ? "ring-2 ring-gold" : "opacity-75 hover:opacity-100",
                )}
              >
                <Image src={photoUrl(id, "th")} alt="" fill unoptimized sizes="64px" className="object-cover" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
