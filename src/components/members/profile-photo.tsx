import Image from "next/image";
import { LockIcon } from "lucide-react";
import { KasutiPattern } from "@/components/brand/kasuti-pattern";
import { photoUrl, type PhotoRef } from "@/lib/photo-rules";
import { cn } from "@/lib/utils";

type Size = "card" | "large";

/**
 * A member's photo slot:
 * - an approved photo, served by the access-checked photo route (no Next image optimiser: it could not pass the login)
 * - "paid members only": a blurred stand-in with a lock. It is not a blurred copy of the photo, so nothing leaks.
 * - no photo yet: the member's initial on a Kasuti-patterned panel (never a stock photo of a person)
 */
export function ProfilePhoto({
  name,
  photo = { kind: "NONE" },
  className,
  size = "card",
  priority = false,
}: {
  name: string;
  photo?: PhotoRef;
  className?: string;
  size?: Size;
  /** Load at once (the main photo at the top of a page). */
  priority?: boolean;
}) {
  if (photo.kind === "PHOTO") {
    return (
      <div className={cn("relative aspect-[4/5] overflow-hidden bg-muted", className)}>
        <Image
          src={photoUrl(photo.id, size === "large" ? "lg" : "th")}
          alt={`Photo of ${name}`}
          fill
          unoptimized
          priority={priority}
          sizes={size === "large" ? "(min-width: 1024px) 400px, 100vw" : "(min-width: 768px) 25vw, 50vw"}
          className="object-cover"
        />
      </div>
    );
  }

  const locked = photo.kind === "PAID_ONLY";
  return (
    <div
      className={cn(
        "relative isolate flex aspect-[4/5] items-center justify-center overflow-hidden bg-[linear-gradient(160deg,var(--primary),var(--maroon-deep))]",
        className,
      )}
    >
      <KasutiPattern className={cn("absolute inset-0 -z-10 h-full w-full text-gold opacity-[0.18]", locked && "scale-110 blur-[3px]")} />
      {locked ? (
        <span aria-hidden="true" className="absolute inset-0 -z-10 bg-[radial-gradient(circle_at_50%_40%,color-mix(in_oklab,var(--gold)_35%,transparent),transparent_60%)] blur-2xl" />
      ) : null}
      <span
        aria-hidden="true"
        className={cn(
          "flex items-center justify-center rounded-full bg-background/10 font-heading font-semibold text-gold-soft ring-1 ring-gold/40",
          size === "large" ? "size-32 text-7xl" : "size-20 text-5xl",
          locked && "blur-[6px]",
        )}
      >
        {name.charAt(0).toUpperCase()}
      </span>
      {locked ? (
        <span className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-center text-primary-foreground">
          <span className="flex size-10 items-center justify-center rounded-full bg-background/15 ring-1 ring-gold/50 backdrop-blur-sm">
            <LockIcon className="size-4 text-gold-soft" aria-hidden="true" />
          </span>
          <span className={cn("px-3 font-medium", size === "large" ? "text-sm" : "text-[0.7rem]")}>Photos for paid members</span>
        </span>
      ) : (
        <span className="absolute inset-x-0 bottom-2 text-center text-[0.7rem] font-medium tracking-wide text-primary-foreground/70">
          Photo not added yet
        </span>
      )}
    </div>
  );
}
