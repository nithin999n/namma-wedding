"use client";

import { useState } from "react";
import { XIcon } from "lucide-react";
import { AdminPhoto } from "@/components/admin/admin-photo";
import { Modal } from "@/components/messages/modal";
import { adminPhotoUrl } from "@/lib/photo-rules";

/** A photo that opens at full size when tapped. */
export function PhotoViewer({ id, alt, caption, className, sizes, size = "th" }: { id: string; alt: string; caption?: string; className?: string; sizes?: string; size?: "lg" | "th" }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={`View full size: ${alt}`} className="block w-full cursor-zoom-in rounded-xl focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none">
        <AdminPhoto id={id} alt={alt} size={size} className={className} sizes={sizes} />
      </button>
      {open ? (
        <Modal labelledBy={`photo-${id}`} onClose={() => setOpen(false)}>
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <h2 id={`photo-${id}`} className="min-w-0 truncate text-lg font-semibold">{caption ?? alt}</h2>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="inline-flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-secondary">
                <XIcon className="size-5" aria-hidden="true" />
              </button>
            </div>
            {/* The processed photo at its own shape; the route sends a fixed WebP, so there is nothing to optimise. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={adminPhotoUrl(id, "lg")} alt={alt} className="mx-auto max-h-[72dvh] w-auto max-w-full rounded-xl" />
          </div>
        </Modal>
      ) : null}
    </>
  );
}
