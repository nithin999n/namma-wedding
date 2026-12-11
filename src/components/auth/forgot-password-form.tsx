"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormField, fieldAria } from "@/components/auth/form-field";
import { OtpField } from "@/components/auth/otp-field";
import { PasswordInput } from "@/components/auth/password-input";
import { SubmitButton } from "@/components/auth/submit-button";
import { FormAlert } from "@/components/auth/form-alert";
import { useCooldown } from "@/components/auth/use-cooldown";
import { apiPost } from "@/lib/api-client";
import { validate, type FieldErrors } from "@/lib/form";
import { emailOnlySchema, resetPasswordSchema } from "@/lib/validation/auth";

const COOLDOWN_SECONDS = 60;

export function ForgotPasswordForm() {
  const router = useRouter();
  const [step, setStep] = useState<"email" | "reset">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState<{ text: string; tone: "error" | "success" } | null>(null);
  const [pending, setPending] = useState(false);
  const cooldown = useCooldown();

  async function requestCode() {
    setMessage(null);
    const result = validate(emailOnlySchema, { email });
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setPending(true);
    const res = await apiPost<{ message: string }>("/auth/forgot-password", result.data);
    setPending(false);
    if (!res.success) {
      if (res.error.retryAfter) cooldown.start(res.error.retryAfter);
      setMessage({ text: res.error.message, tone: "error" });
      return;
    }
    cooldown.start(COOLDOWN_SECONDS);
    setStep("reset");
    setMessage({ text: res.data.message, tone: "success" });
  }

  async function resetPassword() {
    setMessage(null);
    const result = validate(resetPasswordSchema, { email, code, password });
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setPending(true);
    const res = await apiPost<{ message: string }>("/auth/reset-password", result.data);
    if (!res.success) {
      setPending(false);
      setErrors(res.error.fields ?? {});
      setMessage({ text: res.error.message, tone: "error" });
      return;
    }
    router.replace("/login?reset=1");
  }

  return (
    <form
      noValidate
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        void (step === "email" ? requestCode() : resetPassword());
      }}
    >
      <FormAlert message={message?.text} tone={message?.tone} />

      <FormField id="email" label="Email" error={errors.email}>
        <Input
          {...fieldAria("email", errors.email)}
          type="email"
          autoComplete="email"
          inputMode="email"
          className="h-11"
          value={email}
          readOnly={step === "reset"}
          onChange={(e) => {
            setEmail(e.target.value);
            setErrors((x) => ({ ...x, email: "" }));
          }}
        />
      </FormField>

      {step === "reset" ? (
        <>
          <div className="space-y-2">
            <label htmlFor="code" className="block text-sm font-medium">
              6-digit code
            </label>
            <OtpField
              id="code"
              value={code}
              invalid={Boolean(errors.code)}
              onChange={(v) => {
                setCode(v);
                setErrors((x) => ({ ...x, code: "" }));
              }}
            />
            {errors.code ? (
              <p role="alert" className="text-xs font-medium text-destructive">
                {errors.code}
              </p>
            ) : null}
          </div>

          <FormField
            id="password"
            label="New password"
            error={errors.password}
            hint="At least 8 characters, with a letter and a number."
          >
            <PasswordInput
              {...fieldAria("password", errors.password, true)}
              autoComplete="new-password"
              className="h-11"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                setErrors((x) => ({ ...x, password: "" }));
              }}
            />
          </FormField>

          <SubmitButton pending={pending}>Set new password</SubmitButton>

          <div className="flex items-center justify-between text-sm">
            <Button
              type="button"
              variant="link"
              className="h-auto p-0"
              onClick={() => {
                setStep("email");
                setCode("");
                setMessage(null);
              }}
            >
              Use a different email
            </Button>
            <Button
              type="button"
              variant="link"
              className="h-auto p-0 font-semibold"
              disabled={pending || cooldown.seconds > 0}
              onClick={() => void requestCode()}
            >
              {cooldown.seconds > 0 ? `Resend in ${cooldown.seconds}s` : "Resend code"}
            </Button>
          </div>
        </>
      ) : (
        <SubmitButton pending={pending}>Send reset code</SubmitButton>
      )}
    </form>
  );
}
