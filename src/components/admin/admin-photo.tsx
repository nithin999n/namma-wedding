import Image from "next/image";
import { UserRoundIcon } from "lucide-react";
import { photoUrl, type PhotoSize } from "@/lib/photo-rules";
import { cn } from "@/lib/utils";

/** A member photo in the admin area (admins may see pending photos), or a plain stand-in when there is none. */
export function AdminPhoto({
  id,
  alt,
  size = "th",
  className,
  sizes = "96px",
}: {
  id: string | null;
  alt: string;
  size?: PhotoSize;
  className?: string;
  sizes?: string;
}) {
  return (
    <div className={cn("relative shrink-0 overflow-hidden bg-secondary", className)}>
      {id ? (
        <Image src={photoUrl(id, size)} alt={alt} fill unoptimized sizes={sizes} className="object-cover" />
      ) : (
        <span className="flex size-full items-center justify-center text-primary/50" title="No photo yet">
          <UserRoundIcon className="size-1/2" aria-hidden="true" />
          <span className="sr-only">No photo yet</span>
        </span>
      )}
    </div>
  );
}
