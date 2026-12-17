"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2Icon, DownloadIcon, EyeIcon, EyeOffIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/auth/password-input";
import { FormField, fieldAria } from "@/components/auth/form-field";
import { OtpField } from "@/components/auth/otp-field";
import { apiPost, apiRequest } from "@/lib/api-client";
import { logoutAllDevices } from "@/lib/logout";
import { cn } from "@/lib/utils";
import { EMAIL_SETTING_KEYS, EMAIL_SETTING_LABELS, type EmailSettingKey, type EmailSettings } from "@/lib/validation/account";
import type { BlockedMember } from "@/server/services/block.service";

/** A card for one group of settings. */
export function SettingsCard({ id, title, intro, children, danger = false }: { id: string; title: string; intro?: string; children: React.ReactNode; danger?: boolean }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className={cn("scroll-mt-24 rounded-2xl border bg-card p-5 sm:p-6", danger && "border-destructive/30")}>
      <h2 id={`${id}-title`} className={cn("text-2xl font-semibold", danger && "text-destructive")}>{title}</h2>
      {intro ? <p className="mt-1 text-sm text-muted-foreground">{intro}</p> : null}
      <div className="mt-5">{children}</div>
    </section>
  );
}

/** An on/off switch (role="switch"), animated with a transform only. */
function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none disabled:opacity-60",
        checked ? "bg-primary" : "bg-muted-foreground/30",
      )}
    >
      <span
        aria-hidden="true"
        className={cn("inline-block size-5 rounded-full bg-white shadow transition-transform duration-200", checked ? "translate-x-6" : "translate-x-1")}
      />
    </button>
  );
}

// ─── Email notifications ─────────────────────────────────────

export function EmailSettingsForm({ initial }: { initial: EmailSettings }) {
  const [values, setValues] = useState(initial);
  const [saving, setSaving] = useState<EmailSettingKey | null>(null);

  async function change(key: EmailSettingKey, on: boolean) {
    setValues((v) => ({ ...v, [key]: on }));
    setSaving(key);
    const res = await apiRequest<EmailSettings>("/me/settings/email", { method: "PATCH", body: { [key]: on } });
    setSaving(null);
    if (!res.success) {
      setValues((v) => ({ ...v, [key]: !on }));
      toast.error(res.error.message);
      return;
    }
    setValues(res.data);
    toast.success(`${EMAIL_SETTING_LABELS[key].label} emails ${on ? "on" : "off"}.`);
  }

  return (
    <ul className="divide-y">
      {EMAIL_SETTING_KEYS.map((key) => (
        <li key={key} className="flex items-center justify-between gap-4 py-3.5 first:pt-0 last:pb-0">
          <span>
            <span className="block text-sm font-semibold">{EMAIL_SETTING_LABELS[key].label}</span>
            <span className="block text-xs text-muted-foreground">{EMAIL_SETTING_LABELS[key].hint}</span>
          </span>
          <Toggle checked={values[key]} disabled={saving === key} onChange={(v) => void change(key, v)} label={`${EMAIL_SETTING_LABELS[key].label} emails`} />
        </li>
      ))}
    </ul>
  );
}

// ─── Hide profile ────────────────────────────────────────────

export function ProfileVisibilityForm({ status, initialPaused }: { status: "DRAFT" | "LIVE" | "HIDDEN" | "BLOCKED"; initialPaused: boolean }) {
  const router = useRouter();
  const [paused, setPaused] = useState(initialPaused);
  const [pending, setPending] = useState(false);

  async function set(next: boolean) {
    setPending(true);
    const res = await apiPost<{ paused: boolean }>("/me/profile/pause", { paused: next });
    setPending(false);
    if (!res.success) {
      toast.error(res.error.message);
      return;
    }
    setPaused(res.data.paused);
    toast.success(res.data.paused ? "Your profile is hidden. Show it again any time." : "Your profile is visible to members again.");
    router.refresh();
  }

  if (status !== "LIVE") {
    return (
      <p className="text-sm text-muted-foreground">
        {status === "DRAFT" ? "Your profile is not published yet, so it is not shown to anyone." : "Your profile is hidden by our team at the moment."}
      </p>
    );
  }
  return (
    <div className="space-y-4">
      <p className={cn("flex items-start gap-2.5 rounded-xl p-3 text-sm", paused ? "bg-gold/15 text-foreground" : "bg-emerald-50 text-emerald-900")}>
        {paused ? <EyeOffIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" /> : <EyeIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />}
        {paused
          ? "Hidden: members cannot find or open your profile, and you cannot send interests or messages until you show it again."
          : "Visible: members can find your profile in search and matches."}
      </p>
      <Button type="button" variant={paused ? "default" : "outline"} disabled={pending} onClick={() => void set(!paused)} className="h-11 rounded-full px-6">
        {pending ? "Saving…" : paused ? "Show my profile again" : "Hide my profile for now"}
      </Button>
    </div>
  );
}

// ─── Password ────────────────────────────────────────────────

export function ChangePasswordForm() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);

  async function submit() {
    setPending(true);
    setErrors({});
    const res = await apiPost<{ changed: boolean }>("/me/password", { currentPassword: current, newPassword: next });
    setPending(false);
    if (!res.success) {
      setErrors(res.error.fields ?? { _: res.error.message });
      return;
    }
    setCurrent("");
    setNext("");
    toast.success("Password changed. Other devices have been signed out.");
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      className="grid gap-4 sm:grid-cols-2"
      noValidate
    >
      <FormField id="pw-current" label="Current password" error={errors.currentPassword}>
        <PasswordInput {...fieldAria("pw-current", errors.currentPassword)} autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} className="h-11" />
      </FormField>
      <FormField id="pw-new" label="New password" error={errors.newPassword} hint="At least 8 characters, with a letter and a number">
        <PasswordInput {...fieldAria("pw-new", errors.newPassword, true)} autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} className="h-11" />
      </FormField>
      {errors._ ? <p role="alert" className="text-sm font-medium text-destructive sm:col-span-2">{errors._}</p> : null}
      <div className="sm:col-span-2">
        <Button type="submit" disabled={pending} className="h-11 rounded-full px-6">
          {pending ? "Saving…" : "Change password"}
        </Button>
      </div>
    </form>
  );
}

// ─── Email address ───────────────────────────────────────────

export function ChangeEmailForm({ currentEmail }: { currentEmail: string }) {
  const router = useRouter();
  const [email, setEmail] = useState(currentEmail);
  const [step, setStep] = useState<"form" | "code">("form");
  const [newEmail, setNewEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);

  async function sendCode() {
    setPending(true);
    setErrors({});
    const res = await apiPost<{ sentTo: string }>("/me/email/send-code", { newEmail, password });
    setPending(false);
    if (!res.success) {
      const f = res.error.fields;
      setErrors(f?.newEmail || f?.password ? { newEmail: f.newEmail ?? "", password: f.password ?? "" } : { _: res.error.message });
      return;
    }
    setNewEmail(res.data.sentTo);
    setStep("code");
    setPassword("");
  }

  async function verify(value = code) {
    setPending(true);
    setErrors({});
    const res = await apiPost<{ email: string }>("/me/email/verify", { code: value });
    setPending(false);
    if (!res.success) {
      setErrors({ code: res.error.message });
      return;
    }
    setEmail(res.data.email);
    setStep("form");
    setNewEmail("");
    setCode("");
    toast.success("Email changed. We have told your old address too.");
    router.refresh();
  }

  if (step === "code") {
    return (
      <div className="space-y-4">
        <p className="text-sm">
          We sent a 6-digit code to <strong className="break-all">{newEmail}</strong>. Enter it to confirm the new address. It expires in 10 minutes.
        </p>
        <OtpField id="email-code" value={code} onChange={setCode} onComplete={(v) => void verify(v)} invalid={Boolean(errors.code)} disabled={pending} />
        {errors.code ? <p role="alert" className="text-center text-sm font-medium text-destructive">{errors.code}</p> : null}
        <div className="flex flex-wrap justify-center gap-2">
          <Button type="button" disabled={pending || code.length !== 6} onClick={() => void verify()} className="h-11 rounded-full px-6">
            {pending ? "Checking…" : "Confirm new email"}
          </Button>
          <Button type="button" variant="outline" disabled={pending} onClick={() => setStep("form")} className="h-11 rounded-full px-6">
            Use a different email
          </Button>
        </div>
      </div>
    );
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void sendCode();
      }}
      className="space-y-4"
      noValidate
    >
      <p className="text-sm">
        Current email: <strong className="break-all">{email}</strong>
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField id="email-new" label="New email address" error={errors.newEmail || undefined}>
          <Input {...fieldAria("email-new", errors.newEmail || undefined)} type="email" autoComplete="email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} className="h-11" />
        </FormField>
        <FormField id="email-password" label="Your password" error={errors.password || undefined}>
          <PasswordInput {...fieldAria("email-password", errors.password || undefined)} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className="h-11" />
        </FormField>
      </div>
      {errors._ ? <p role="alert" className="text-sm font-medium text-destructive">{errors._}</p> : null}
      <Button type="submit" disabled={pending} className="h-11 rounded-full px-6">
        {pending ? "Sending…" : "Send code to new email"}
      </Button>
    </form>
  );
}

// ─── Blocked members ─────────────────────────────────────────

export function BlockedList({ initial }: { initial: BlockedMember[] }) {
  const [items, setItems] = useState(initial);
  const [pending, setPending] = useState<string | null>(null);

  async function unblock(m: BlockedMember) {
    setPending(m.profileCode);
    const res = await apiRequest<{ blocked: boolean }>(`/blocks/${m.profileCode}`, { method: "DELETE" });
    setPending(null);
    if (!res.success) {
      toast.error(res.error.message);
      return;
    }
    setItems((list) => list.filter((x) => x.profileCode !== m.profileCode));
    toast.success(`${m.firstName} is unblocked.`);
  }

  if (!items.length) return <p className="text-sm text-muted-foreground">You have not blocked anyone.</p>;
  return (
    <ul className="divide-y rounded-xl border">
      {items.map((m) => (
        <li key={m.profileCode} className="flex items-center justify-between gap-3 px-4 py-3">
          <span className="text-sm">
            <span className="font-semibold">{m.firstName}</span> <span className="text-xs text-muted-foreground">{m.profileCode}</span>
          </span>
          <Button type="button" variant="outline" size="sm" disabled={pending === m.profileCode} onClick={() => void unblock(m)} className="rounded-full">
            {pending === m.profileCode ? "…" : "Unblock"}
          </Button>
        </li>
      ))}
    </ul>
  );
}

// ─── Log out of all devices ──────────────────────────────────

export function LogoutAllDevices() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setPending(true);
    setError(null);
    const res = await logoutAllDevices();
    // On success the page is already loading the home page, so `pending` stays on.
    if (!res.ok) {
      setPending(false);
      setError(res.message);
    }
  }

  return (
    <div className="space-y-3">
      <Button type="button" variant="outline" onClick={() => void submit()} disabled={pending} className="h-11 rounded-full px-6">
        {pending ? "Logging out…" : "Log out of all devices"}
      </Button>
      {error ? <p role="alert" className="text-sm font-medium text-destructive">{error}</p> : null}
    </div>
  );
}

// ─── Download my data ────────────────────────────────────────

export function DownloadData() {
  return (
    <Button asChild variant="outline" className="h-11 rounded-full px-6">
      {/* A plain link: the browser saves the JSON file the API sends as an attachment. */}
      <a href="/api/v1/me/export" download>
        <DownloadIcon className="size-4" aria-hidden="true" /> Download my data
      </a>
    </Button>
  );
}

// ─── Delete account ──────────────────────────────────────────

export function DeleteAccountForm() {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);

  async function submit() {
    setPending(true);
    setErrors({});
    const res = await apiPost<{ deleted: boolean }>("/me/delete", { password, confirm });
    setPending(false);
    if (!res.success) {
      setErrors(res.error.fields ?? { _: res.error.message });
      return;
    }
    setDone(true);
    // A full page load, so nothing from the signed-in session stays in memory.
    window.setTimeout(() => window.location.replace(`${window.location.origin}/`), 2500);
  }

  if (done) {
    return (
      <p role="status" className="flex items-start gap-2.5 text-sm">
        <CheckCircle2Icon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
        Your account has been deleted. Thank you for trying Nammawedding. Taking you to the home page…
      </p>
    );
  }
  if (!open) {
    return (
      <Button type="button" variant="outline" onClick={() => setOpen(true)} className="h-11 rounded-full border-destructive/40 px-6 text-destructive hover:bg-destructive/5 hover:text-destructive">
        Delete my account
      </Button>
    );
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      className="nw-bubble space-y-4"
      noValidate
    >
      <ul className="list-disc space-y-1 pl-5 text-sm text-foreground/85">
        <li>Your profile leaves search at once and you are signed out everywhere.</li>
        <li>Your photos, messages you sent, and your name and personal details are removed or anonymised.</li>
        <li>Any membership ends, with no refund. Payment records are kept as the law requires.</li>
        <li>This cannot be undone. You can register again later with the same email.</li>
      </ul>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField id="del-password" label="Your password" error={errors.password}>
          <PasswordInput {...fieldAria("del-password", errors.password)} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className="h-11" />
        </FormField>
        <FormField id="del-confirm" label="Type DELETE to confirm" error={errors.confirm}>
          <Input {...fieldAria("del-confirm", errors.confirm)} autoComplete="off" value={confirm} onChange={(e) => setConfirm(e.target.value)} className="h-11" />
        </FormField>
      </div>
      {errors._ ? <p role="alert" className="text-sm font-medium text-destructive">{errors._}</p> : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="destructive" disabled={pending || !password || confirm.trim().toUpperCase() !== "DELETE"} className="h-11 rounded-full px-6">
          {pending ? "Deleting…" : "Delete my account forever"}
        </Button>
        <Button type="button" variant="outline" disabled={pending} onClick={() => setOpen(false)} className="h-11 rounded-full px-6">
          Keep my account
        </Button>
      </div>
    </form>
  );
}
