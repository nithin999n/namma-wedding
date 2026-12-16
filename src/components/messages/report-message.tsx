"use client";

import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/messages/modal";
import { apiPost } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { MESSAGE_REPORT_REASONS } from "@/lib/validation/account";
import { REPORT_REASON_LABELS } from "@/lib/validation/report";
import type { ChatMessage } from "@/server/services/message.service";

type Reason = (typeof MESSAGE_REPORT_REASONS)[number];

/** Report one received message: a reason and an optional note go to the team, with the message text. */
export function ReportMessageDialog({ message, name, onClose }: { message: ChatMessage; name: string; onClose: (sent: boolean) => void }) {
  const id = useId();
  const [reason, setReason] = useState<Reason | "">("");
  const [details, setDetails] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);

  async function send() {
    if (!reason) {
      setErrors({ reason: "Choose a reason" });
      return;
    }
    setPending(true);
    setErrors({});
    const res = await apiPost<{ reported: boolean }>(`/messages/${message.id}/report`, { reason, details });
    setPending(false);
    if (!res.success) {
      setErrors(res.error.fields ?? { _: res.error.message });
      return;
    }
    onClose(true);
  }

  return (
    <Modal labelledBy={`${id}-title`} onClose={() => onClose(false)}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
        className="space-y-4"
        noValidate
      >
        <div>
          <h2 id={`${id}-title`} className="text-2xl font-semibold">Report this message</h2>
          <p className="mt-1 text-sm text-muted-foreground">Our team will read it and act quickly. {name} will not know who reported it.</p>
        </div>
        <blockquote className="line-clamp-4 rounded-xl border-l-3 border-gold bg-secondary/60 px-3 py-2 text-sm whitespace-pre-line">{message.body}</blockquote>
        <fieldset aria-describedby={errors.reason ? `${id}-reason-error` : undefined}>
          <legend className="text-sm font-medium">What is wrong?</legend>
          <div className="mt-2 space-y-1.5">
            {MESSAGE_REPORT_REASONS.map((r) => (
              <label
                key={r}
                className={cn(
                  "flex cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2.5 text-sm transition-colors",
                  reason === r ? "border-primary bg-primary/5" : "hover:bg-muted",
                )}
              >
                <input type="radio" name={`${id}-reason`} value={r} checked={reason === r} onChange={() => setReason(r)} className="accent-primary" />
                {REPORT_REASON_LABELS[r]}
              </label>
            ))}
          </div>
          {errors.reason ? <p id={`${id}-reason-error`} role="alert" className="mt-1.5 text-xs font-medium text-destructive">{errors.reason}</p> : null}
        </fieldset>
        <div className="space-y-1.5">
          <label htmlFor={`${id}-details`} className="text-sm font-medium">
            Anything else we should know? {reason === "OTHER" ? null : <span className="font-normal text-muted-foreground">(optional)</span>}
          </label>
          <textarea
            id={`${id}-details`}
            value={details}
            onChange={(e) => setDetails(e.target.value)}
            maxLength={1000}
            rows={3}
            aria-invalid={errors.details ? true : undefined}
            className="w-full rounded-xl border bg-background px-3 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          />
          {errors.details ? <p role="alert" className="text-xs font-medium text-destructive">{errors.details}</p> : null}
        </div>
        {errors._ ? <p role="alert" className="text-sm font-medium text-destructive">{errors._}</p> : null}
        <div className="flex gap-2">
          <Button type="submit" disabled={pending} className="h-11 flex-1 rounded-full">{pending ? "Sending…" : "Send report"}</Button>
          <Button type="button" variant="outline" onClick={() => onClose(false)} className="h-11 flex-1 rounded-full">Cancel</Button>
        </div>
      </form>
    </Modal>
  );
}
