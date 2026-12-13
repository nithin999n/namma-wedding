import Image from "next/image";
import Link from "next/link";
import { ClockIcon, ImagePlusIcon } from "lucide-react";
import { photoUrl } from "@/lib/photo-rules";
import { cn } from "@/lib/utils";

interface OwnPhotoItem {
  id: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  isPrimary?: boolean;
}

/** The main photo the member will be seen with: the chosen main photo, else the first one not rejected. */
export function pickOwnMain(photos: OwnPhotoItem[]): OwnPhotoItem | null {
  const usable = photos.filter((p) => p.status !== "REJECTED");
  return usable.find((p) => p.isPrimary) ?? usable[0] ?? null;
}

/**
 * The member's own main photo (they can see it before approval), with a small "awaiting approval" mark.
 * Without a photo it becomes an "Add photo" link to the Photos section.
 */
export function OwnPhoto({
  photos,
  name,
  className,
  tone = "dark",
}: {
  photos: OwnPhotoItem[];
  name: string;
  className?: string;
  /** "light" on maroon backgrounds. */
  tone?: "light" | "dark";
}) {
  const main = pickOwnMain(photos);
  if (!main) {
    return (
      <Link
        href="/account/profile#photos"
        className={cn(
          "flex flex-col items-center justify-center gap-1 border-2 border-dashed text-center text-xs font-semibold transition-colors",
          tone === "light" ? "border-gold/60 text-gold-soft hover:bg-white/10" : "border-border text-primary hover:border-gold hover:bg-gold/5",
          className,
        )}
      >
        <ImagePlusIcon className="size-5" aria-hidden="true" />
        Add photo
      </Link>
    );
  }
  return (
    <div className={cn("relative overflow-hidden bg-muted ring-1", tone === "light" ? "ring-gold/60" : "ring-border", className)}>
      <Image src={photoUrl(main.id, "th")} alt={`Photo of ${name}`} fill unoptimized sizes="128px" className="object-cover" />
      {main.status === "PENDING" ? (
        <span className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-1 bg-gold/95 py-0.5 text-[0.62rem] font-semibold text-accent-foreground">
          <ClockIcon className="size-3" aria-hidden="true" /> Awaiting approval
        </span>
      ) : null}
    </div>
  );
}
