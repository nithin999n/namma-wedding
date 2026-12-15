import Image from "next/image";
import Link from "next/link";
import { BriefcaseIcon, EyeOffIcon, MapPinIcon } from "lucide-react";
import { KasutiPattern } from "@/components/brand/kasuti-pattern";
import { visitorPhotoUrl } from "@/lib/photo-rules";
import { cn } from "@/lib/utils";
import type { PreviewCard as Card, VisitorPhoto as Photo } from "@/server/services/showcase.service";

/**
 * A member's photo for visitors. Blurred photos arrive from the server as a 16×20 image, so the real photo is never
 * sent; the CSS blur only smooths the enlarged pixels.
 */
export function VisitorPhoto({ name, photo, className, large = false }: { name: string; photo: Photo; className?: string; large?: boolean }) {
  if (photo.kind === "NONE") {
    return (
      <div className={cn("relative isolate flex aspect-[4/5] items-center justify-center overflow-hidden bg-[linear-gradient(160deg,var(--primary),var(--maroon-deep))]", className)}>
        <KasutiPattern className="absolute inset-0 -z-10 h-full w-full text-gold opacity-[0.18]" />
        <span
          aria-hidden="true"
          className={cn(
            "flex items-center justify-center rounded-full bg-background/10 font-heading font-semibold text-gold-soft ring-1 ring-gold/40",
            large ? "size-32 text-7xl" : "size-20 text-5xl",
          )}
        >
          {name.charAt(0).toUpperCase()}
        </span>
      </div>
    );
  }
  const blurred = photo.kind === "BLURRED";
  return (
    <div className={cn("relative aspect-[4/5] overflow-hidden bg-muted", className)}>
      <Image
        src={visitorPhotoUrl(photo.id)}
        alt={blurred ? `Blurred photo of ${name}` : `Photo of ${name}`}
        fill
        unoptimized
        sizes={large ? "(min-width: 1024px) 400px, 100vw" : "(min-width: 768px) 25vw, 50vw"}
        className={cn("object-cover", blurred && "scale-125 blur-xl")}
      />
      {blurred ? (
        <span className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-1.5 bg-gradient-to-t from-black/55 to-transparent px-2 pt-8 pb-2.5 text-[0.7rem] font-semibold text-white">
          <EyeOffIcon className="size-3.5" aria-hidden="true" /> Register to see photos
        </span>
      ) : null}
    </div>
  );
}

/** One profile in the public preview. Only first name, age, city, religion, occupation and profile ID. */
export function PreviewCard({ p, query = "", className }: { p: Card; query?: string; className?: string }) {
  return (
    <article
      className={cn(
        "group flex h-full flex-col overflow-hidden rounded-2xl border bg-card text-card-foreground transition-[transform,box-shadow,border-color] duration-300 hover:-translate-y-0.5 hover:border-gold/60 hover:shadow-[0_18px_40px_-28px_rgba(42,26,20,0.45)] motion-reduce:hover:translate-y-0",
        className,
      )}
    >
      <Link href={`/browse/${p.profileCode}${query}`} className="flex flex-1 flex-col outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
        <VisitorPhoto name={p.firstName} photo={p.photo} />
        <div className="flex flex-1 flex-col gap-1.5 p-4">
          <div>
            <h3 className="flex min-w-0 text-xl font-semibold">
              <span className="truncate">{p.firstName}</span>
              <span className="shrink-0">, {p.age}</span>
            </h3>
            <p className="text-[0.7rem] font-semibold tracking-wide text-muted-foreground">{p.profileCode}</p>
          </div>
          {p.city ? (
            <p className="flex items-center gap-1.5 text-sm text-foreground/80">
              <MapPinIcon className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
              <span className="truncate">{p.city}</span>
            </p>
          ) : null}
          {p.occupation ? (
            <p className="flex items-center gap-1.5 text-sm text-foreground/80">
              <BriefcaseIcon className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
              <span className="truncate">{p.occupation}</span>
            </p>
          ) : null}
          {p.religion ? <p className="text-sm text-muted-foreground">{p.religion}</p> : null}
          <span className="mt-auto pt-2 text-sm font-semibold text-primary group-hover:underline">View profile</span>
        </div>
      </Link>
    </article>
  );
}
