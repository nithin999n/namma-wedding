"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { BanIcon, CheckIcon, EyeOffIcon, RotateCcwIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { apiPost } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import type { ProfileStatus } from "@/components/account/bits";

type Action = "HIDE" | "BLOCK" | "RESTORE";

const DONE: Record<Action, (name: string, status: ProfileStatus) => string> = {
  HIDE: (n) => `${n}'s profile is hidden from search. The member was emailed.`,
  BLOCK: (n) => `${n} is blocked and signed out. The member was emailed.`,
  RESTORE: (n, s) => (s === "LIVE" ? `Reports on ${n}'s profile dismissed. It stays live.` : `${n}'s profile is restored.`),
};

/**
 * One-click moderation for a profile. Hide is immediate; Block asks once, because it also blocks the
 * account. Restore brings back a hidden or blocked profile; on a live profile with reports it is
 * "Keep live" (dismiss the reports).
 */
export function ModerationActions({
  profileId,
  name,
  status,
  hasReports = false,
  size = "default",
}: {
  profileId: string;
  name: string;
  status: ProfileStatus;
  /** Shows "Keep live" on a live profile. */
  hasReports?: boolean;
  size?: "default" | "sm";
}) {
  const router = useRouter();
  const [pending, setPending] = useState<Action | null>(null);

  async function run(action: Action) {
    if (action === "BLOCK" && !window.confirm(`Block ${name}? The profile is hidden and the account is blocked and signed out. You can unblock later.`)) return;
    setPending(action);
    const res = await apiPost<{ status: ProfileStatus }>(`/admin/profiles/${profileId}/moderate`, { action });
    setPending(null);
    if (!res.success) {
      toast.error(res.error.message);
      return;
    }
    toast.success(DONE[action](name, status));
    router.refresh();
  }

  const cls = cn("rounded-full", size === "sm" && "h-8 px-3 text-xs");
  const busy = pending !== null;
  return (
    <div className="flex flex-wrap gap-2">
      {status === "LIVE" && hasReports ? (
        <Button type="button" size={size === "sm" ? "sm" : "default"} variant="outline" disabled={busy} onClick={() => run("RESTORE")} className={cls}>
          <CheckIcon className="size-4" aria-hidden="true" /> {pending === "RESTORE" ? "Saving…" : "Keep live"}
        </Button>
      ) : null}
      {status === "LIVE" ? (
        <Button type="button" size={size === "sm" ? "sm" : "default"} variant="outline" disabled={busy} onClick={() => run("HIDE")} className={cls}>
          <EyeOffIcon className="size-4" aria-hidden="true" /> {pending === "HIDE" ? "Hiding…" : "Hide"}
        </Button>
      ) : null}
      {status === "HIDDEN" || status === "BLOCKED" ? (
        <Button type="button" size={size === "sm" ? "sm" : "default"} variant="outline" disabled={busy} onClick={() => run("RESTORE")} className={cls}>
          <RotateCcwIcon className="size-4" aria-hidden="true" /> {pending === "RESTORE" ? "Restoring…" : status === "BLOCKED" ? "Unblock" : "Restore"}
        </Button>
      ) : null}
      {status !== "BLOCKED" ? (
        <Button type="button" size={size === "sm" ? "sm" : "default"} variant="destructive" disabled={busy} onClick={() => run("BLOCK")} className={cls}>
          <BanIcon className="size-4" aria-hidden="true" /> {pending === "BLOCK" ? "Blocking…" : "Block"}
        </Button>
      ) : null}
    </div>
  );
}
