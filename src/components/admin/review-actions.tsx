"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckIcon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { apiPost } from "@/lib/api-client";

/** Approve, or reject with a reason the member sees (profiles and photos share this). */
export function ReviewActions({
  endpoint,
  id,
  approvedMessage,
  rejectedMessage,
  placeholder = "e.g. Please remove the phone number from 'About me' and add your education details.",
}: {
  /** e.g. /admin/profiles/:id/review */
  endpoint: string;
  /** Unique id for the reason field. */
  id: string;
  approvedMessage: string;
  rejectedMessage: string;
  placeholder?: string;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<"idle" | "rejecting">("idle");
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send(decision: "APPROVE" | "REJECT") {
    setPending(true);
    setError(null);
    const res = await apiPost(endpoint, { decision, reason: decision === "REJECT" ? reason : null });
    setPending(false);
    if (!res.success) {
      setError(res.error.fields?.reason ?? res.error.message);
      return;
    }
    toast.success(decision === "APPROVE" ? approvedMessage : rejectedMessage);
    router.refresh();
  }

  if (mode === "rejecting") {
    return (
      <div className="space-y-2">
        <label htmlFor={`reason-${id}`} className="text-sm font-medium">
          Reason (the member will see this)
        </label>
        <textarea
          id={`reason-${id}`}
          rows={3}
          maxLength={500}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder={placeholder}
          className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40"
          aria-invalid={error ? true : undefined}
        />
        {error ? <p className="text-xs font-medium text-destructive">{error}</p> : null}
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="destructive" disabled={pending} onClick={() => send("REJECT")} className="rounded-full">
            {pending ? "Sending…" : "Send back to member"}
          </Button>
          <Button type="button" variant="ghost" disabled={pending} onClick={() => setMode("idle")} className="rounded-full">
            Cancel
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <Button type="button" disabled={pending} onClick={() => send("APPROVE")} className="rounded-full">
          <CheckIcon className="size-4" aria-hidden="true" /> {pending ? "Approving…" : "Approve"}
        </Button>
        <Button type="button" variant="outline" disabled={pending} onClick={() => setMode("rejecting")} className="rounded-full">
          <XIcon className="size-4" aria-hidden="true" /> Reject
        </Button>
      </div>
      {error ? <p className="text-xs font-medium text-destructive">{error}</p> : null}
    </div>
  );
}
