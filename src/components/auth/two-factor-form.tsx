"use client";

import { useCallback, useEffect, useState } from "react";
import { BackupCodes } from "@/components/admin/backup-codes";
import { FormAlert } from "@/components/auth/form-alert";
import { OtpField } from "@/components/auth/otp-field";
import { SubmitButton } from "@/components/auth/submit-button";
import { Input } from "@/components/ui/input";
import { apiPost } from "@/lib/api-client";
import { ErrorCode, type ApiError } from "@/lib/api-types";
import { safeNextPath } from "@/lib/form";
import { logoutThisDevice } from "@/lib/logout";
import type { TwoFactorSetup } from "@/server/services/two-factor.service";

/** A full page load, so nothing the router remembered from before the login is used. */
function openAdmin(): void {
  const next = safeNextPath(new URLSearchParams(window.location.search).get("next"), "/admin");
  window.location.replace(next.startsWith("/admin") ? next : "/admin");
}

/** The step's time ran out (or it was finished in another tab): start from the login page again. */
const isOver = (e: ApiError) => e.code === ErrorCode.UNAUTHENTICATED;
const toLogin = () => window.location.replace("/login?session=expired");

export function TwoFactorForm({ mode }: { mode: "SETUP" | "CODE" }) {
  return (
    <div className="space-y-6">
      {mode === "SETUP" ? <Setup /> : <EnterCode />}
      <p className="text-center text-sm">
        <button type="button" onClick={() => void logoutThisDevice()} className="min-h-11 px-3 font-semibold text-primary hover:underline">
          Use a different account
        </button>
      </p>
    </div>
  );
}

function EnterCode() {
  const [backup, setBackup] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(value: string) {
    if (pending) return;
    setPending(true);
    setError(null);
    const res = await apiPost<{ backupCodesLeft: number | null }>("/auth/2fa/verify", { code: value });
    if (res.success) return openAdmin(); // stays "pending" while the page loads
    if (isOver(res.error)) return toLogin();
    setPending(false);
    setError(res.error.message);
    setCode("");
  }

  return (
    <form
      noValidate
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        void submit(code);
      }}
    >
      <FormAlert message={error} />
      {backup ? (
        <div className="space-y-1.5">
          <label htmlFor="backup-code" className="text-sm font-medium">Backup code</label>
          <Input id="backup-code" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={20} placeholder="ABCDE-23456" className="h-12 text-center text-lg tracking-widest uppercase" />
        </div>
      ) : (
        <div>
          <label htmlFor="totp" className="sr-only">6-digit code</label>
          <OtpField id="totp" value={code} onChange={setCode} onComplete={(v) => void submit(v)} invalid={Boolean(error)} disabled={pending} />
        </div>
      )}
      <SubmitButton pending={pending}>Continue</SubmitButton>
      <p className="text-center text-sm">
        <button
          type="button"
          className="min-h-11 px-3 font-medium text-primary hover:underline"
          onClick={() => {
            setBackup(!backup);
            setCode("");
            setError(null);
          }}
        >
          {backup ? "Use the authenticator app instead" : "Lost your phone? Use a backup code"}
        </button>
      </p>
    </form>
  );
}

function Setup() {
  const [setup, setSetup] = useState<TwoFactorSetup | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const load = useCallback(async () => {
    const res = await apiPost<TwoFactorSetup>("/auth/2fa/setup");
    if (res.success) setSetup(res.data);
    else if (isOver(res.error)) toLogin();
    else setError(res.error.message);
  }, []);
  useEffect(() => {
    const t = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(t);
  }, [load]);

  async function submit(value: string) {
    if (pending) return;
    setPending(true);
    setError(null);
    const res = await apiPost<{ backupCodes: string[] }>("/auth/2fa/enable", { code: value });
    setPending(false);
    if (res.success) return setCodes(res.data.backupCodes);
    if (isOver(res.error)) return toLogin();
    setError(res.error.message);
    setCode("");
  }

  if (codes) {
    return (
      <div className="space-y-4">
        <h2 className="text-2xl font-semibold">Save your backup codes</h2>
        <BackupCodes codes={codes} onDone={openAdmin} doneLabel="Open the admin panel" />
      </div>
    );
  }
  return (
    <form
      noValidate
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        void submit(code);
      }}
    >
      <FormAlert message={error} />
      <ol className="space-y-6 text-sm">
        <li>
          <p><span className="font-semibold">1.</span> Install Google Authenticator (or any authenticator app) on your phone, then scan this code.</p>
          <div className="mt-3 flex justify-center">
            {setup ? (
              <svg viewBox={`0 0 ${setup.qr.size} ${setup.qr.size}`} className="size-52 rounded-xl border bg-white" role="img" aria-label="QR code for your authenticator app" shapeRendering="crispEdges">
                <path d={setup.qr.path} fill="#000" />
              </svg>
            ) : (
              <div className="size-52 animate-pulse rounded-xl bg-muted" aria-label="Loading the QR code" role="status" />
            )}
          </div>
          <div className="mt-3 rounded-xl border bg-card p-3 text-center">
            <p className="text-xs text-muted-foreground">On the same phone? Enter this key by hand (type: time based)</p>
            <p className="mt-1 min-h-6 font-mono text-sm font-semibold break-words select-all" data-testid="manual-key">{setup?.manualKey ?? "…"}</p>
          </div>
        </li>
        <li className="space-y-3">
          <label htmlFor="totp-setup" className="block"><span className="font-semibold">2.</span> Enter the 6-digit code the app shows.</label>
          <OtpField id="totp-setup" value={code} onChange={setCode} onComplete={(v) => void submit(v)} invalid={Boolean(error)} disabled={pending || !setup} />
        </li>
      </ol>
      <SubmitButton pending={pending}>Turn on and continue</SubmitButton>
    </form>
  );
}
