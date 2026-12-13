"use client";

import { useState } from "react";
import { LockOpenIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { apiPost } from "@/lib/api-client";

/** Lets the team unblock a member who hit the code, verification or sign-in limit. */
export function ClearRateLimits() {
  const [email, setEmail] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setNote(null);
    setPending(true);
    const res = await apiPost<{ email: string; cleared: number }>("/admin/rate-limits/clear", { email });
    setPending(false);
    if (!res.success) {
      setError(res.error.fields?.email ?? res.error.message);
      return;
    }
    if (res.data.cleared > 0) {
      toast.success(`Limits cleared for ${res.data.email}. They can try again now.`);
      setEmail("");
    } else {
      setNote(
        `No email limits were active for ${res.data.email}. If they are still blocked, it is the limit on their network, which lifts by itself within 15 minutes.`,
      );
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-3 rounded-2xl border bg-card p-5 sm:p-6">
      <div className="flex items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-secondary text-primary">
          <LockOpenIcon className="size-4" aria-hidden="true" />
        </span>
        <div>
          <h3 className="text-xl font-semibold">Unblock an email</h3>
          <p className="text-sm text-muted-foreground">
            For a member who sees “Please try again in … minutes” while registering, verifying or logging in.
          </p>
        </div>
      </div>
      <label htmlFor="clear-limits-email" className="block text-sm font-medium">
        Member&apos;s email
      </label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          id="clear-limits-email"
          type="email"
          autoComplete="off"
          inputMode="email"
          required
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            setError(null);
          }}
          placeholder="name@example.com"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "clear-limits-error" : undefined}
          className="h-11 w-full min-w-0 rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40 aria-invalid:border-destructive"
        />
        <Button type="submit" disabled={pending || email.trim() === ""} className="h-11 shrink-0 rounded-full px-6">
          {pending ? "Clearing…" : "Clear limits"}
        </Button>
      </div>
      {error ? (
        <p id="clear-limits-error" role="alert" className="text-xs font-medium text-destructive">
          {error}
        </p>
      ) : null}
      {note ? (
        <p role="status" className="text-sm text-foreground/80">
          {note}
        </p>
      ) : null}
    </form>
  );
}
