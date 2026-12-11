"use client";

import { useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormField, fieldAria } from "@/components/auth/form-field";
import { OtpField } from "@/components/auth/otp-field";
import { SubmitButton } from "@/components/auth/submit-button";
import { FormAlert } from "@/components/auth/form-alert";
import { useCooldown } from "@/components/auth/use-cooldown";
import { apiPost } from "@/lib/api-client";
import { homePathFor, validate, type FieldErrors } from "@/lib/form";
import { clearPendingEmail, getPendingEmail } from "@/lib/pending-email";
import { emailOnlySchema, verifyEmailSchema } from "@/lib/validation/auth";
import type { AuthSuccess } from "@/lib/api-types";

const noopSubscribe = () => () => {};

export function VerifyEmailForm() {
  const router = useRouter();
  const storedEmail = useSyncExternalStore(noopSubscribe, getPendingEmail, () => "");
  const [typedEmail, setTypedEmail] = useState<string | null>(null);
  const email = typedEmail ?? storedEmail;

  const [code, setCode] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState<{ text: string; tone: "error" | "success" } | null>(null);
  const [pending, setPending] = useState(false);
  const [resending, setResending] = useState(false);
  const cooldown = useCooldown();

  async function submit(currentCode: string) {
    setMessage(null);
    const result = validate(verifyEmailSchema, { email, code: currentCode });
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setPending(true);
    const res = await apiPost<AuthSuccess>("/auth/verify-email", result.data);
    if (!res.success) {
      setPending(false);
      setErrors(res.error.fields ?? {});
      setMessage({ text: res.error.message, tone: "error" });
      setCode("");
      return;
    }
    clearPendingEmail();
    toast.success(`Welcome to Nammawedding, ${res.data.user.firstName ?? "friend"}!`);
    router.replace(homePathFor(res.data.user.role));
    router.refresh();
  }

  async function resend() {
    setMessage(null);
    const result = validate(emailOnlySchema, { email });
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setResending(true);
    const res = await apiPost<{ message: string; cooldownSeconds: number }>("/auth/resend-verification", result.data);
    setResending(false);
    if (!res.success) {
      if (res.error.retryAfter) cooldown.start(res.error.retryAfter);
      setMessage({ text: res.error.message, tone: "error" });
      return;
    }
    cooldown.start(res.data.cooldownSeconds);
    setMessage({ text: "A new code is on its way. Check your inbox (and spam folder).", tone: "success" });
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
      <FormAlert message={message?.text} tone={message?.tone} />

      {storedEmail && typedEmail === null ? (
        <p className="rounded-lg border bg-card px-4 py-3 text-sm">
          Code sent to <span className="font-semibold">{storedEmail}</span>{" "}
          <button
            type="button"
            className="ml-1 text-primary underline-offset-2 hover:underline"
            onClick={() => setTypedEmail(storedEmail)}
          >
            Change
          </button>
        </p>
      ) : (
        <FormField id="email" label="Email" error={errors.email}>
          <Input
            {...fieldAria("email", errors.email)}
            type="email"
            autoComplete="email"
            className="h-11"
            value={email}
            onChange={(e) => {
              setTypedEmail(e.target.value);
              setErrors((x) => ({ ...x, email: "" }));
            }}
          />
        </FormField>
      )}

      <div className="space-y-2">
        <label htmlFor="code" className="block text-center text-sm font-medium">
          6-digit code
        </label>
        <OtpField
          id="code"
          value={code}
          invalid={Boolean(errors.code)}
          disabled={pending}
          onChange={(v) => {
            setCode(v);
            setErrors((x) => ({ ...x, code: "" }));
          }}
          onComplete={(v) => void submit(v)}
        />
        {errors.code ? (
          <p role="alert" className="text-center text-xs font-medium text-destructive">
            {errors.code}
          </p>
        ) : null}
      </div>

      <SubmitButton pending={pending}>Verify email</SubmitButton>

      <div className="text-center text-sm text-muted-foreground">
        Didn&apos;t get the code?{" "}
        <Button
          type="button"
          variant="link"
          className="h-auto p-0 font-semibold"
          disabled={resending || cooldown.seconds > 0}
          onClick={() => void resend()}
        >
          {cooldown.seconds > 0 ? `Resend in ${cooldown.seconds}s` : "Resend code"}
        </Button>
      </div>
    </form>
  );
}
