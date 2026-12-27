"use client";

import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/messages/modal";

/** Asks for a short text (a reason or a note) in a dialog. `onSubmit` returns an error message to keep it open, or null. */
export function ReasonDialog({
  title, text, label, confirmLabel, quick = [], required = true, destructive = false, maxLength = 400, onSubmit, onClose,
}: {
  title: string;
  text: string;
  label: string;
  confirmLabel: string;
  quick?: string[];
  required?: boolean;
  destructive?: boolean;
  maxLength?: number;
  onSubmit: (value: string) => Promise<string | null>;
  onClose: () => void;
}) {
  const id = useId();
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    const problem = await onSubmit(value.trim());
    setPending(false);
    if (problem) setError(problem);
    else onClose();
  }

  return (
    <Modal labelledBy={`${id}-title`} onClose={onClose}>
      <form onSubmit={submit} noValidate className="space-y-4">
        <div>
          <h2 id={`${id}-title`} className="text-2xl font-semibold">{title}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{text}</p>
        </div>
        {quick.length ? (
          <div className="flex flex-wrap gap-1.5">
            {quick.map((q) => (
              <button key={q} type="button" onClick={() => setValue(q)} className="rounded-full border px-2.5 py-1 text-left text-xs transition-colors hover:border-gold hover:bg-gold/10">
                {q.split(".")[0]}
              </button>
            ))}
          </div>
        ) : null}
        <div>
          <label htmlFor={`${id}-text`} className="mb-1 block text-sm font-medium">{label}</label>
          <textarea
            id={`${id}-text`}
            rows={4}
            maxLength={maxLength}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            aria-invalid={error ? true : undefined}
            className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40 aria-invalid:border-destructive"
          />
          {error ? <p role="alert" className="mt-1 text-sm font-medium text-destructive">{error}</p> : null}
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="ghost" className="h-11 rounded-full px-5" disabled={pending} onClick={onClose}>Cancel</Button>
          <Button type="submit" variant={destructive ? "destructive" : "default"} className="h-11 rounded-full px-6" disabled={pending || (required && !value.trim())}>
            {pending ? "Saving…" : confirmLabel}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
