import Image from "next/image";
import { photoUrl, type PhotoRef } from "@/lib/photo-rules";
import { cn } from "@/lib/utils";

/** A small round photo for message lists and the chat header; the initial on maroon when there is no photo to show. */
export function Avatar({ name, photo, className }: { name: string; photo: PhotoRef | null; className?: string }) {
  return (
    <span className={cn("relative inline-flex size-12 shrink-0 overflow-hidden rounded-full bg-primary ring-2 ring-gold/40", className)}>
      {photo?.kind === "PHOTO" ? (
        <Image src={photoUrl(photo.id, "th")} alt="" fill unoptimized sizes="48px" className="object-cover" />
      ) : (
        <span aria-hidden="true" className="flex size-full items-center justify-center font-heading text-xl font-semibold text-gold-soft">
          {name.charAt(0).toUpperCase()}
        </span>
      )}
    </span>
  );
}
