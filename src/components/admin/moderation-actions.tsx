"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { BanIcon, CheckCheckIcon, CheckIcon, EyeOffIcon, MailWarningIcon, RotateCcwIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { apiPost } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import type { ProfileStatus } from "@/components/account/bits";

type Action = "HIDE" | "BLOCK" | "RESTORE" | "WARN" | "RESOLVE";

const DONE: Record<Action, (name: string, status: ProfileStatus) => string> = {
  HIDE: (n) => `${n}'s profile is hidden from search. The member was emailed.`,
  BLOCK: (n) => `${n} is blocked and signed out. The member was emailed.`,
  RESTORE: (n, s) => (s === "LIVE" ? `Reports on ${n}'s profile dismissed. It stays live.` : `${n}'s profile is restored.`),
  WARN: (n) => `Warning emailed to ${n}. Their open reports are resolved.`,
  RESOLVE: (n) => `Reports on ${n}'s profile marked resolved.`,
};

/**
 * One-click moderation for a profile (every action goes to the admin action log). Hide is immediate; Block asks
 * once, because it also blocks the account. Restore brings back a hidden or blocked profile. With open reports:
 * Warn (emails the member, optional note), Mark resolved, and on a live profile Keep live (dismiss the reports).
 */
export function ModerationActions({
  profileId,
  name,
  status,
  hasReports = false,
  allowWarn = false,
  size = "default",
}: {
  profileId: string;
  name: string;
  status: ProfileStatus;
  /** Shows Keep live / Mark resolved / Warn. */
  hasReports?: boolean;
  /** Shows Warn even without open reports (member page). */
  allowWarn?: boolean;
  size?: "default" | "sm";
}) {
  const router = useRouter();
  const [pending, setPending] = useState<Action | null>(null);

  async function run(action: Action) {
    let note: string | undefined;
    if (action === "BLOCK" && !window.confirm(`Block ${name}? The profile is hidden and the account is blocked and signed out. You can unblock later.`)) return;
    if (action === "WARN") {
      const typed = window.prompt(`Warn ${name} by email. Add a short note for the member (optional):`, "");
      if (typed === null) return;
      note = typed.trim() || undefined;
    }
    setPending(action);
    const res = await apiPost<{ status: ProfileStatus }>(`/admin/profiles/${profileId}/moderate`, { action, ...(note ? { note } : {}) });
    setPending(null);
    if (!res.success) {
      toast.error(res.error.message);
      return;
    }
    toast.success(DONE[action](name, status));
    router.refresh();
  }

  const btnSize = size === "sm" ? "sm" : "default";
  const cls = cn("rounded-full", size === "sm" && "h-8 px-3 text-xs");
  const busy = pending !== null;
  return (
    <div className="flex flex-wrap gap-2">
      {status === "LIVE" && hasReports ? (
        <Button type="button" size={btnSize} variant="outline" disabled={busy} onClick={() => run("RESTORE")} className={cls}>
          <CheckIcon className="size-4" aria-hidden="true" /> {pending === "RESTORE" ? "Saving…" : "Keep live"}
        </Button>
      ) : null}
      {hasReports ? (
        <Button type="button" size={btnSize} variant="outline" disabled={busy} onClick={() => run("RESOLVE")} className={cls}>
          <CheckCheckIcon className="size-4" aria-hidden="true" /> {pending === "RESOLVE" ? "Saving…" : "Mark resolved"}
        </Button>
      ) : null}
      {(hasReports || allowWarn) && status !== "BLOCKED" ? (
        <Button type="button" size={btnSize} variant="outline" disabled={busy} onClick={() => run("WARN")} className={cls}>
          <MailWarningIcon className="size-4" aria-hidden="true" /> {pending === "WARN" ? "Sending…" : "Warn"}
        </Button>
      ) : null}
      {status === "LIVE" ? (
        <Button type="button" size={btnSize} variant="outline" disabled={busy} onClick={() => run("HIDE")} className={cls}>
          <EyeOffIcon className="size-4" aria-hidden="true" /> {pending === "HIDE" ? "Hiding…" : "Hide"}
        </Button>
      ) : null}
      {status === "HIDDEN" || status === "BLOCKED" ? (
        <Button type="button" size={btnSize} variant="outline" disabled={busy} onClick={() => run("RESTORE")} className={cls}>
          <RotateCcwIcon className="size-4" aria-hidden="true" /> {pending === "RESTORE" ? "Restoring…" : status === "BLOCKED" ? "Unblock" : "Restore"}
        </Button>
      ) : null}
      {status !== "BLOCKED" ? (
        <Button type="button" size={btnSize} variant="destructive" disabled={busy} onClick={() => run("BLOCK")} className={cls}>
          <BanIcon className="size-4" aria-hidden="true" /> {pending === "BLOCK" ? "Blocking…" : "Block"}
        </Button>
      ) : null}
    </div>
  );
}
