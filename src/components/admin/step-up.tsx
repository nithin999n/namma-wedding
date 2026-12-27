"use client";

import { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";
import { ShieldCheckIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/messages/modal";
import { ErrorCode, type ApiResponse } from "@/lib/api-types";

interface Ask {
  title: string;
  text?: string;
  confirmLabel: string;
  destructive?: boolean;
}
type Run<T> = (code: string) => Promise<ApiResponse<T>>;
type StepUp = <T>(ask: Ask, run: Run<T>) => Promise<ApiResponse<T> | null>;

const StepUpContext = createContext<StepUp | null>(null);

interface Open {
  ask: Ask;
  run: Run<unknown>;
  finish: (r: ApiResponse<unknown> | null) => void;
}

/**
 * Asks for a fresh authenticator code before a sensitive action, then runs it with that code. The window stays open
 * for another try when the code was wrong or already used; any other answer goes back to the caller. Null: cancelled.
 */
export function StepUpProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState<Open | null>(null);
  const stepUp = useCallback<StepUp>(
    (ask, run) =>
      new Promise((resolve) => {
        setOpen({
          ask,
          run,
          finish: (r) => {
            setOpen(null);
            resolve(r as Awaited<ReturnType<typeof run>> | null);
          },
        });
      }),
    [],
  );
  const value = useMemo(() => stepUp, [stepUp]);
  return (
    <StepUpContext.Provider value={value}>
      {children}
      {open ? <StepUpDialog {...open} /> : null}
    </StepUpContext.Provider>
  );
}

export function useStepUp(): StepUp {
  const v = useContext(StepUpContext);
  if (!v) throw new Error("useStepUp needs StepUpProvider (the admin layout)");
  return v;
}

function StepUpDialog({ ask, run, finish }: Open) {
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const cancel = useCallback(() => {
    if (!busy.current) finish(null);
  }, [finish]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setError(null);
    const res = await run(code.trim());
    busy.current = false;
    setPending(false);
    const retry: string[] = [ErrorCode.INVALID_OTP, ErrorCode.FRESH_CODE_REQUIRED, ErrorCode.RATE_LIMITED];
    if (!res.success && retry.includes(res.error.code)) {
      setError(res.error.message);
      setCode("");
      return;
    }
    finish(res);
  }

  return (
    <Modal labelledBy="step-up-title" onClose={cancel}>
      <form onSubmit={submit} noValidate className="space-y-4">
        <div className="flex items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-gold/15 text-primary ring-1 ring-gold/40">
            <ShieldCheckIcon className="size-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 id="step-up-title" className="text-2xl font-semibold">{ask.title}</h2>
            {ask.text ? <p className="mt-1 text-sm text-muted-foreground">{ask.text}</p> : null}
          </div>
        </div>
        <div>
          <label htmlFor="step-up-code" className="mb-1 block text-sm font-medium">Fresh code from your authenticator app</label>
          <input
            id="step-up-code"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={20}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "step-up-error" : "step-up-help"}
            className="h-12 w-full rounded-lg border border-input bg-background px-3 text-center text-xl tracking-[0.3em] tabular-nums outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40 aria-invalid:border-destructive"
          />
          {error ? (
            <p id="step-up-error" role="alert" className="mt-1 text-sm font-medium text-destructive">{error}</p>
          ) : (
            <p id="step-up-help" className="mt-1 text-xs text-muted-foreground">Each code works once. A backup code works too.</p>
          )}
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="ghost" className="h-11 rounded-full px-5" disabled={pending} onClick={cancel}>Cancel</Button>
          <Button type="submit" variant={ask.destructive ? "destructive" : "default"} className="h-11 rounded-full px-6" disabled={pending || code.trim().length < 6}>
            {pending ? "Checking…" : ask.confirmLabel}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
