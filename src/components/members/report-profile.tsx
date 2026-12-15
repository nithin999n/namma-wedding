"use client";

import { useId, useState } from "react";
import { CheckCircle2Icon, FlagIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiPost } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { REPORT_REASONS, REPORT_REASON_LABELS, type ReportReason } from "@/lib/validation/report";

/**
 * "Report this profile": a reason and an optional note go to the team's reports queue. After reports
 * from several members the profile is hidden until the team checks it. The reporter is never told that.
 */
export function ReportProfile({ profileCode, name }: { profileCode: string; name: string }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<ReportReason | "">("");
  const [details, setDetails] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);

  async function send() {
    if (!reason) {
      setErrors({ reason: "Choose a reason" });
      return;
    }
    setPending(true);
    setErrors({});
    const res = await apiPost<{ received: boolean }>(`/profiles/${profileCode}/report`, { reason, details });
    setPending(false);
    if (!res.success) {
      setErrors({ ...(res.error.fields ?? {}), ...(res.error.fields ? {} : { _: res.error.message }) });
      return;
    }
    setSent(true);
  }

  if (sent) {
    return (
      <p role="status" className="flex gap-2.5 rounded-2xl border bg-card p-5 text-sm">
        <CheckCircle2Icon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
        <span>Thank you. Our team will look into it. {name} will not know who reported the profile.</span>
      </p>
    );
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-sm text-muted-foreground transition-colors hover:text-destructive focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        <FlagIcon className="size-4" aria-hidden="true" /> Report this profile
      </button>
    );
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
      className="space-y-4 rounded-2xl border bg-card p-5"
      aria-labelledby={`${id}-title`}
      noValidate
    >
      <div>
        <h2 id={`${id}-title`} className="text-xl font-semibold">Report this profile</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Our team monitors profiles and acts quickly on reports. {name} will not know who reported it.
        </p>
      </div>
      <fieldset aria-describedby={errors.reason ? `${id}-reason-error` : undefined}>
        <legend className="text-sm font-medium">What is wrong?</legend>
        <div className="mt-2 space-y-1.5">
          {REPORT_REASONS.map((r) => (
            <label
              key={r}
              className={cn(
                "flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-sm transition-colors has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/40",
                reason === r ? "border-primary bg-primary/5" : "hover:bg-muted/60",
              )}
            >
              <input
                type="radio"
                name={`${id}-reason`}
                value={r}
                checked={reason === r}
                onChange={() => {
                  setReason(r);
                  setErrors({});
                }}
                className="accent-[var(--primary)]"
              />
              {REPORT_REASON_LABELS[r]}
            </label>
          ))}
        </div>
        {errors.reason ? <p id={`${id}-reason-error`} className="mt-1.5 text-xs font-medium text-destructive">{errors.reason}</p> : null}
      </fieldset>
      <div className="space-y-1.5">
        <label htmlFor={`${id}-details`} className="text-sm font-medium">
          Details {reason === "OTHER" ? "" : <span className="font-normal text-muted-foreground">(optional)</span>}
        </label>
        <textarea
          id={`${id}-details`}
          rows={3}
          maxLength={1000}
          value={details}
          onChange={(e) => setDetails(e.target.value)}
          placeholder="Anything that helps our team, e.g. what they said or asked for."
          aria-invalid={errors.details ? true : undefined}
          aria-describedby={errors.details ? `${id}-details-error` : undefined}
          className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40 aria-invalid:border-destructive"
        />
        {errors.details ? <p id={`${id}-details-error`} className="text-xs font-medium text-destructive">{errors.details}</p> : null}
      </div>
      {errors._ ? <p role="alert" className="text-sm font-medium text-destructive">{errors._}</p> : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="destructive" disabled={pending} className="rounded-full">
          <FlagIcon className="size-4" aria-hidden="true" /> {pending ? "Sending…" : "Send report"}
        </Button>
        <Button type="button" variant="ghost" disabled={pending} onClick={() => setOpen(false)} className="rounded-full">
          Cancel
        </Button>
      </div>
    </form>
  );
}
