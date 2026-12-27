"use client";

import { useState } from "react";
import { KeyRoundIcon, SmartphoneIcon } from "lucide-react";
import { toast } from "sonner";
import { BackupCodes } from "@/components/admin/backup-codes";
import { useStepUp } from "@/components/admin/step-up";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/api-client";

/** New backup codes, or a new phone, for your own admin login. Both ask for a fresh code. */
export function SecurityActions() {
  const stepUp = useStepUp();
  const [codes, setCodes] = useState<string[] | null>(null);

  async function newCodes() {
    const res = await stepUp({ title: "Make new backup codes", text: "Your old backup codes stop working.", confirmLabel: "Make new codes" }, (code) =>
      apiRequest<{ backupCodes: string[] }>("/admin/security/backup-codes", { method: "POST", code }),
    );
    if (res?.success) setCodes(res.data.backupCodes);
    else if (res) toast.error(res.error.message);
  }

  async function newPhone() {
    const res = await stepUp(
      { title: "Move to a new phone", text: "Your authenticator is removed and you are logged out everywhere. Log in again to scan a new QR code.", confirmLabel: "Remove and log out", destructive: true },
      (code) => apiRequest<{ reset: true }>("/admin/security/reset", { method: "POST", code }),
    );
    if (res?.success) window.location.replace("/login");
    else if (res) toast.error(res.error.message);
  }

  if (codes) {
    return (
      <div className="max-w-md rounded-2xl border-2 border-gold/60 bg-card p-5">
        <h3 className="mb-3 text-xl font-semibold">Your new backup codes</h3>
        <BackupCodes codes={codes} doneLabel="Done" onDone={() => window.location.reload()} />
      </div>
    );
  }
  return (
    <div className="flex flex-wrap gap-2">
      <Button type="button" variant="outline" className="h-11 rounded-full px-5" onClick={() => void newCodes()}>
        <KeyRoundIcon className="size-4" aria-hidden="true" /> New backup codes
      </Button>
      <Button type="button" variant="outline" className="h-11 rounded-full px-5" onClick={() => void newPhone()}>
        <SmartphoneIcon className="size-4" aria-hidden="true" /> Move to a new phone
      </Button>
    </div>
  );
}
