"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Input } from "@/components/ui/input";
import { FormField, fieldAria } from "@/components/auth/form-field";
import { PasswordInput } from "@/components/auth/password-input";
import { SubmitButton } from "@/components/auth/submit-button";
import { FormAlert } from "@/components/auth/form-alert";
import { apiPost } from "@/lib/api-client";
import { ErrorCode, type AuthSuccess } from "@/lib/api-types";
import { homePathFor, safeNextPath, validate, type FieldErrors } from "@/lib/form";
import { setPendingEmail } from "@/lib/pending-email";
import { loginSchema } from "@/lib/validation/auth";

/** Reads ?session=expired / ?reset=1 — rendered inside <Suspense> by the page. */
export function LoginNotice() {
  const params = useSearchParams();
  if (params.get("reset") === "1") {
    return <FormAlert tone="success" message="Password changed. Please log in with your new password." />;
  }
  if (params.get("session") === "expired") {
    return <FormAlert message="Your session has ended. Please log in again." />;
  }
  return null;
}

export function LoginForm({ notice }: { notice?: React.ReactNode }) {
  const router = useRouter();
  const [values, setValues] = useState({ email: "", password: "" });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const set = (key: keyof typeof values) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setValues((v) => ({ ...v, [key]: e.target.value }));
    setErrors((x) => ({ ...x, [key]: "" }));
  };

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormError(null);
    const result = validate(loginSchema, values);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setPending(true);
    const res = await apiPost<AuthSuccess>("/auth/login", result.data);
    if (!res.success) {
      setPending(false);
      if (res.error.code === ErrorCode.EMAIL_NOT_VERIFIED) {
        setPendingEmail(result.data.email);
        void apiPost("/auth/resend-verification", { email: result.data.email });
        router.push("/verify-email");
        return;
      }
      setErrors(res.error.fields ?? {});
      setFormError(res.error.message);
      return;
    }
    const home = homePathFor(res.data.user.role);
    const requested = safeNextPath(new URLSearchParams(window.location.search).get("next"), home);
    if (res.data.twoFactor) {
      router.replace(`/two-factor${requested.startsWith("/admin/") ? `?next=${encodeURIComponent(requested)}` : ""}`);
      router.refresh();
      return;
    }
    // A ?next= left over from the other role's area would only bounce through the proxy.
    const next = requested.startsWith(home === "/admin" ? "/account" : "/admin") ? home : requested;
    router.replace(next);
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5">
      {notice}
      <FormAlert message={formError} />

      <FormField id="email" label="Email" error={errors.email}>
        <Input
          {...fieldAria("email", errors.email)}
          type="email"
          autoComplete="email"
          inputMode="email"
          className="h-11"
          value={values.email}
          onChange={set("email")}
        />
      </FormField>

      <div className="space-y-1.5">
        <FormField id="password" label="Password" error={errors.password}>
          <PasswordInput
            {...fieldAria("password", errors.password)}
            autoComplete="current-password"
            className="h-11"
            value={values.password}
            onChange={set("password")}
          />
        </FormField>
        <div className="text-right">
          <Link href="/forgot-password" className="text-sm font-medium text-primary hover:underline">
            Forgot password?
          </Link>
        </div>
      </div>

      <SubmitButton pending={pending}>Log in</SubmitButton>
    </form>
  );
}
