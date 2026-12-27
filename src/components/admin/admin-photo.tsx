"use client";

import { useState } from "react";
import Image from "next/image";
import { ImageOffIcon, UserRoundIcon } from "lucide-react";
import { adminPhotoUrl, type PhotoSize } from "@/lib/photo-rules";
import { cn } from "@/lib/utils";

/** A member photo in the admin area, from the admin-only route. A plain stand-in when there is none, or its file is gone. */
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
  const [failed, setFailed] = useState(false);
  const Icon = id ? ImageOffIcon : UserRoundIcon;
  const label = id ? "Photo file no longer available" : "No photo yet";
  return (
    <div className={cn("relative shrink-0 overflow-hidden bg-secondary", className)}>
      {id && !failed ? (
        <Image src={adminPhotoUrl(id, size)} alt={alt} fill unoptimized sizes={sizes} className="object-cover" onError={() => setFailed(true)} />
      ) : (
        <span className="flex size-full items-center justify-center text-primary/50" title={label}>
          <Icon className="size-1/2 max-h-12" aria-hidden="true" />
          <span className="sr-only">{label}</span>
        </span>
      )}
    </div>
  );
}
