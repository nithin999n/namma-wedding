"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { BanIcon, CheckCheckIcon, CheckIcon, EyeOffIcon, MailWarningIcon, RotateCcwIcon } from "lucide-react";
import { toast } from "sonner";
import { DISABLE_REASONS } from "@/components/admin/member-actions";
import { ReasonDialog } from "@/components/admin/reason-dialog";
import { Button } from "@/components/ui/button";
import { apiPost } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import type { ProfileStatus } from "@/components/account/bits";

type Action = "HIDE" | "BLOCK" | "RESTORE" | "WARN" | "RESOLVE";

const DONE: Record<Action, (name: string, status: ProfileStatus) => string> = {
  HIDE: (n) => `${n}'s profile is hidden from search. The member was emailed.`,
  BLOCK: (n) => `${n}'s account is disabled and logged out. The member was emailed your reason.`,
  RESTORE: (n, s) => (s === "LIVE" ? `Reports on ${n}'s profile dismissed. It stays live.` : `${n}'s profile is restored.`),
  WARN: (n) => `Warning emailed to ${n}. Their open reports are resolved.`,
  RESOLVE: (n) => `Reports on ${n}'s profile marked resolved.`,
};

/**
 * One-click moderation for a profile (every action goes to the admin action log). Hide is immediate; Disable
 * asks for a reason, because it also closes the account. Restore brings back a hidden or blocked profile. With open reports:
 * Warn (emails the member, optional note), Mark resolved, and on a live profile Keep live (dismiss the reports).
 */
export function ModerationActions({
  profileId,
  name,
  status,
  hasReports = false,
  allowWarn = false,
  allowDisable = true,
  size = "default",
}: {
  profileId: string;
  name: string;
  status: ProfileStatus;
  /** Shows Keep live / Mark resolved / Warn. */
  hasReports?: boolean;
  /** Shows Warn even without open reports (member page). */
  allowWarn?: boolean;
  /** Off on the member page, which has its own "Disable account". */
  allowDisable?: boolean;
  size?: "default" | "sm";
}) {
  const router = useRouter();
  const [pending, setPending] = useState<Action | null>(null);
  const [dialog, setDialog] = useState<"WARN" | "BLOCK" | null>(null);

  async function run(action: Action, note?: string): Promise<string | null> {
    setPending(action);
    const res = await apiPost<{ status: ProfileStatus }>(`/admin/profiles/${profileId}/moderate`, { action, ...(note ? { note } : {}) });
    setPending(null);
    if (!res.success) {
      if (action !== "WARN" && action !== "BLOCK") toast.error(res.error.message);
      return res.error.message;
    }
    toast.success(DONE[action](name, status));
    router.refresh();
    return null;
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
        <Button type="button" size={btnSize} variant="outline" disabled={busy} onClick={() => setDialog("WARN")} className={cls}>
          <MailWarningIcon className="size-4" aria-hidden="true" /> {pending === "WARN" ? "Sending…" : "Warn"}
        </Button>
      ) : null}
      {status === "LIVE" ? (
        <Button type="button" size={btnSize} variant="outline" disabled={busy} onClick={() => run("HIDE")} className={cls}>
          <EyeOffIcon className="size-4" aria-hidden="true" /> {pending === "HIDE" ? "Hiding…" : "Hide"}
        </Button>
      ) : null}
      {status === "HIDDEN" || (status === "BLOCKED" && allowDisable) ? (
        <Button type="button" size={btnSize} variant="outline" disabled={busy} onClick={() => run("RESTORE")} className={cls}>
          <RotateCcwIcon className="size-4" aria-hidden="true" /> {pending === "RESTORE" ? "Restoring…" : status === "BLOCKED" ? "Activate" : "Restore"}
        </Button>
      ) : null}
      {status !== "BLOCKED" && allowDisable ? (
        <Button type="button" size={btnSize} variant="destructive" disabled={busy} onClick={() => setDialog("BLOCK")} className={cls}>
          <BanIcon className="size-4" aria-hidden="true" /> {pending === "BLOCK" ? "Disabling…" : "Disable"}
        </Button>
      ) : null}
      {dialog ? (
        <ReasonDialog
          title={dialog === "WARN" ? `Warn ${name}` : `Disable ${name}'s account`}
          text={dialog === "WARN" ? "The member gets a warning by email. Open reports are marked resolved." : "They are logged out everywhere, cannot log in, and the profile leaves search. You can activate it again later."}
          label={dialog === "WARN" ? "Note for the member (optional)" : "Reason (the member gets this by email)"}
          confirmLabel={dialog === "WARN" ? "Send warning" : "Disable and email member"}
          quick={dialog === "WARN" ? [] : DISABLE_REASONS}
          required={dialog === "BLOCK"}
          destructive={dialog === "BLOCK"}
          onSubmit={(note) => run(dialog, note || undefined)}
          onClose={() => setDialog(null)}
        />
      ) : null}
    </div>
  );
}
