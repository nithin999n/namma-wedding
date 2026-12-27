"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { BanIcon, MailIcon, RotateCcwIcon, Trash2Icon, UserCheckIcon } from "lucide-react";
import { toast } from "sonner";
import { ReasonDialog } from "@/components/admin/reason-dialog";
import { useStepUp } from "@/components/admin/step-up";
import { Button } from "@/components/ui/button";
import { apiPost, apiRequest } from "@/lib/api-client";

type Action = "reset-limits" | "resend-verification" | "activate";

export const DISABLE_REASONS = [
  "The profile does not appear to be genuine.",
  "Several members reported this account.",
  "Asking other members for money.",
  "You asked us to disable your account.",
];

/** Account actions on the member page. Disable / activate email the member; deleting needs a fresh code. All logged. */
export function MemberActions({ userId, name, status }: { userId: string; name: string; status: string }) {
  const router = useRouter();
  const stepUp = useStepUp();
  const [pending, setPending] = useState<Action | null>(null);
  const [dialog, setDialog] = useState<"disable" | "delete" | null>(null);

  async function run(action: Action) {
    setPending(action);
    const res = await apiPost<{ cleared?: number }>(`/admin/users/${userId}/${action}`);
    setPending(null);
    if (!res.success) return void toast.error(res.error.message);
    toast.success(
      action === "reset-limits"
        ? `Limits cleared (${res.data.cleared ?? 0}). ${name} can try again now.`
        : action === "resend-verification"
          ? `A new verification code was emailed to ${name}.`
          : `${name}'s account is active again. The member was emailed.`,
    );
    router.refresh();
  }

  async function disable(reason: string): Promise<string | null> {
    const res = await apiPost(`/admin/users/${userId}/disable`, { reason });
    if (!res.success) return res.error.fields?.reason ?? res.error.message;
    toast.success(`${name}'s account is disabled and logged out. The member was emailed your reason.`);
    router.refresh();
    return null;
  }

  async function remove(reason: string) {
    setDialog(null);
    const res = await stepUp({ title: `Delete ${name}'s account`, text: "This cannot be undone here. Payment records are kept.", confirmLabel: "Delete account", destructive: true }, (code) =>
      apiRequest(`/admin/users/${userId}/delete`, { method: "POST", body: reason ? { reason } : {}, code }),
    );
    if (!res) return;
    if (!res.success) return void toast.error(res.error.message);
    toast.success(`${name}'s account was deleted.`);
    router.refresh();
  }

  if (status === "DELETED") return <p className="text-sm text-muted-foreground">This account is deleted.</p>;
  const busy = pending !== null;
  return (
    <div className="flex flex-wrap gap-2">
      {status === "BLOCKED" ? (
        <Button type="button" className="h-10 rounded-full px-4" disabled={busy} onClick={() => run("activate")}>
          <UserCheckIcon className="size-4" aria-hidden="true" /> {pending === "activate" ? "Activating…" : "Activate account"}
        </Button>
      ) : (
        <Button type="button" variant="destructive" className="h-10 rounded-full px-4" disabled={busy} onClick={() => setDialog("disable")}>
          <BanIcon className="size-4" aria-hidden="true" /> Disable account
        </Button>
      )}
      <Button type="button" variant="outline" className="h-10 rounded-full px-4" disabled={busy} onClick={() => run("reset-limits")}>
        <RotateCcwIcon className="size-4" aria-hidden="true" /> {pending === "reset-limits" ? "Clearing…" : "Reset rate limits"}
      </Button>
      {status === "PENDING_VERIFICATION" ? (
        <Button type="button" variant="outline" className="h-10 rounded-full px-4" disabled={busy} onClick={() => run("resend-verification")}>
          <MailIcon className="size-4" aria-hidden="true" /> {pending === "resend-verification" ? "Sending…" : "Resend verification"}
        </Button>
      ) : null}
      <Button type="button" variant="destructive" className="h-10 rounded-full px-4" disabled={busy} onClick={() => setDialog("delete")}>
        <Trash2Icon className="size-4" aria-hidden="true" /> Delete account
      </Button>
      {dialog === "disable" ? (
        <ReasonDialog
          title={`Disable ${name}'s account`}
          text="They are logged out everywhere, cannot log in, and the profile leaves search. You can activate it again later."
          label="Reason (the member gets this by email)"
          confirmLabel="Disable and email member"
          quick={DISABLE_REASONS}
          destructive
          onSubmit={disable}
          onClose={() => setDialog(null)}
        />
      ) : null}
      {dialog === "delete" ? (
        <ReasonDialog
          title={`Delete ${name}'s account`}
          text="They can no longer log in and the profile is shown nowhere. Payment records are kept. Next you confirm with a code."
          label="Reason (kept in the action log, optional)"
          confirmLabel="Continue"
          required={false}
          maxLength={300}
          destructive
          onSubmit={async (reason) => {
            void remove(reason);
            return null;
          }}
          onClose={() => setDialog(null)}
        />
      ) : null}
    </div>
  );
}
