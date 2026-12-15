"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { MailIcon, RotateCcwIcon, Trash2Icon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { apiPost } from "@/lib/api-client";

type Action = "reset-limits" | "resend-verification" | "delete";

/** Account actions on the member page: reset rate limits, resend the verification code, soft delete. All logged. */
export function MemberActions({ userId, name, status }: { userId: string; name: string; status: string }) {
  const router = useRouter();
  const [pending, setPending] = useState<Action | null>(null);

  async function run(action: Action) {
    let body: Record<string, string> = {};
    if (action === "delete") {
      if (!window.confirm(`Delete ${name}'s account? They can no longer log in and the profile is shown nowhere. Payment records are kept. This cannot be undone here.`)) return;
      const reason = window.prompt("Reason (kept in the action log, optional):", "");
      if (reason === null) return;
      body = reason.trim() ? { reason: reason.trim() } : {};
    }
    setPending(action);
    const res = await apiPost<{ cleared?: number }>(`/admin/users/${userId}/${action}`, body);
    setPending(null);
    if (!res.success) {
      toast.error(res.error.message);
      return;
    }
    toast.success(
      action === "reset-limits"
        ? `Limits cleared (${res.data.cleared ?? 0}). ${name} can try again now.`
        : action === "resend-verification"
          ? `A new verification code was emailed to ${name}.`
          : `${name}'s account was deleted.`,
    );
    router.refresh();
  }

  if (status === "DELETED") return <p className="text-sm text-muted-foreground">This account is deleted.</p>;
  const busy = pending !== null;
  return (
    <div className="flex flex-wrap gap-2">
      <Button type="button" variant="outline" className="rounded-full" disabled={busy} onClick={() => run("reset-limits")}>
        <RotateCcwIcon className="size-4" aria-hidden="true" /> {pending === "reset-limits" ? "Clearing…" : "Reset rate limits"}
      </Button>
      {status === "PENDING_VERIFICATION" ? (
        <Button type="button" variant="outline" className="rounded-full" disabled={busy} onClick={() => run("resend-verification")}>
          <MailIcon className="size-4" aria-hidden="true" /> {pending === "resend-verification" ? "Sending…" : "Resend verification"}
        </Button>
      ) : null}
      <Button type="button" variant="destructive" className="rounded-full" disabled={busy} onClick={() => run("delete")}>
        <Trash2Icon className="size-4" aria-hidden="true" /> {pending === "delete" ? "Deleting…" : "Delete account"}
      </Button>
    </div>
  );
}
