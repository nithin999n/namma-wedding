import Link from "next/link";
import { MapPinIcon, StarIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { ProfilePhoto } from "@/components/members/profile-photo";
import type { ProfileCard as Card } from "@/server/services/search.service";

/** One profile in search / matches / interests. Free fields only. */
export function ProfileCard({ p, footer }: { p: Card; footer?: React.ReactNode }) {
  const place = p.city ?? p.state;
  return (
    <article
      className={cn(
        "group relative flex h-full flex-col overflow-hidden rounded-2xl border bg-card transition-[transform,box-shadow,border-color] duration-300 hover:-translate-y-0.5 hover:border-gold/60 hover:shadow-[0_18px_40px_-28px_rgba(42,26,20,0.45)]",
        p.highlighted && "border-gold/70 shadow-[0_14px_34px_-26px_rgba(184,137,46,0.9)]",
      )}
    >
      <Link href={`/profile/${p.profileCode}`} className="flex flex-1 flex-col outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
        <div className="relative">
          <ProfilePhoto name={p.firstName} photo={p.photo} />
          {p.highlighted ? (
            <span className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-full bg-gold/95 px-2 py-0.5 text-[0.65rem] font-bold tracking-wide text-accent-foreground shadow-sm">
              <StarIcon className="size-3 fill-current" aria-hidden="true" /> Featured
            </span>
          ) : null}
        </div>
        <div className="flex flex-1 flex-col gap-1.5 p-4">
          <div>
            {/* A long name shortens, but the age always stays visible. */}
            <h3 className="flex min-w-0 text-xl font-semibold">
              <span className="truncate">{p.firstName}</span>
              <span className="shrink-0">, {p.age}</span>
            </h3>
            <p className="text-[0.7rem] font-semibold tracking-wide text-muted-foreground">{p.profileCode}</p>
          </div>
          {place ? (
            <p className="flex items-center gap-1.5 text-sm text-foreground/80">
              <MapPinIcon className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
              <span className="truncate">{place}</span>
            </p>
          ) : null}
          <p className="text-sm text-muted-foreground">{[p.religion, p.motherTongue].filter(Boolean).join(" · ")}</p>
          <span className="mt-auto pt-2 text-sm font-semibold text-primary group-hover:underline">View profile</span>
        </div>
      </Link>
      {footer ? <div className="border-t px-4 py-3">{footer}</div> : null}
    </article>
  );
}

export function ProfileGrid({ children }: { children: React.ReactNode }) {
  return (
    <>
      {/* Keeps the heading order h1 → h2 → h3 (cards) for screen readers. */}
      <h2 className="sr-only">Profiles</h2>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">{children}</div>
    </>
  );
}

export function ProfileGridSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4" aria-hidden="true">
      {Array.from({ length: 8 }, (_, i) => (
        <div key={i} className="aspect-[4/6.5] animate-pulse rounded-2xl bg-muted" />
      ))}
    </div>
  );
}
