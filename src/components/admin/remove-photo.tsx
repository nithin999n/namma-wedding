"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { Trash2Icon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { apiPost } from "@/lib/api-client";

const QUICK_REASONS = [
  "Your face is not clearly visible. Please add a recent photo of just you.",
  "This photo shows contact details (a phone number, email or social media ID).",
  "This photo does not appear to be of the person in the profile.",
  "This photo is not suitable for a matrimony profile.",
];

/** Remove a live photo. A reason is required: the member sees it under the photo and gets it by email. */
export function RemovePhoto({ photoId, compact = false }: { photoId: string; compact?: boolean }) {
  const id = useId();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send() {
    setPending(true);
    setError(null);
    const res = await apiPost(`/admin/photos/${photoId}/remove`, { reason });
    setPending(false);
    if (!res.success) {
      setError(res.error.fields?.reason ?? res.error.message);
      return;
    }
    toast.success("Photo removed. The member was emailed your reason.");
    setOpen(false);
    router.refresh();
  }

  if (!open) {
    return (
      <Button type="button" variant="outline" size={compact ? "sm" : "default"} onClick={() => setOpen(true)} className="rounded-full">
        <Trash2Icon className="size-4" aria-hidden="true" /> Remove photo
      </Button>
    );
  }
  return (
    <div className="space-y-2">
      <label htmlFor={`${id}-reason`} className="text-sm font-medium">
        Reason (the member sees this)
      </label>
      <div className="flex flex-wrap gap-1.5">
        {QUICK_REASONS.map((r) => (
          <button
            key={r}
            type="button"
            onClick={() => setReason(r)}
            className="rounded-full border px-2.5 py-1 text-left text-xs transition-colors hover:border-gold hover:bg-gold/10"
          >
            {r.split(".")[0]}
          </button>
        ))}
      </div>
      <textarea
        id={`${id}-reason`}
        rows={3}
        maxLength={500}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        aria-invalid={error ? true : undefined}
        className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40"
      />
      {error ? <p className="text-xs font-medium text-destructive">{error}</p> : null}
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="destructive" size="sm" disabled={pending || !reason.trim()} onClick={() => void send()} className="rounded-full">
          {pending ? "Removing…" : "Remove and email member"}
        </Button>
        <Button type="button" variant="ghost" size="sm" disabled={pending} onClick={() => setOpen(false)} className="rounded-full">
          Cancel
        </Button>
      </div>
    </div>
  );
}
