import Image from "next/image";
import Link from "next/link";
import { ImagePlusIcon } from "lucide-react";
import { photoUrl } from "@/lib/photo-rules";
import { cn } from "@/lib/utils";

interface OwnPhotoItem {
  id: string;
  status: "LIVE" | "REMOVED";
  isPrimary?: boolean;
}

/** The main photo the member is seen with: the chosen main photo, else the first live one (never a removed one). */
export function pickOwnMain(photos: OwnPhotoItem[]): OwnPhotoItem | null {
  const live = photos.filter((p) => p.status === "LIVE");
  return live.find((p) => p.isPrimary) ?? live[0] ?? null;
}

/** The member's own main photo. Without a photo it becomes an "Add photo" link to the Photos section. */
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
    </div>
  );
}
