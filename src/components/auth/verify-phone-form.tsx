"use client";

import { useState } from "react";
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

interface Status {
  phone: string | null;
  verified: boolean;
  resendIn: number;
}

/** SMS code for the mobile number (shown only when SMS verification is switched on). */
export function VerifyPhoneForm({ initial }: { initial: Status }) {
  const router = useRouter();
  const [status, setStatus] = useState(initial);
  const [changing, setChanging] = useState(initial.phone === null);
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(initial.resendIn > 0);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<{ text: string; tone: "error" | "success" } | null>(null);
  const [pending, setPending] = useState(false);
  const cooldown = useCooldown();

  async function send() {
    setMessage(null);
    setPending(true);
    const res = await apiPost<Status>("/me/phone/send-code", changing ? { phone } : {});
    setPending(false);
    if (!res.success) {
      if (res.error.retryAfter) cooldown.start(res.error.retryAfter);
      setErrors(res.error.fields ?? {});
      setMessage({ text: res.error.message, tone: "error" });
      return;
    }
    setStatus(res.data);
    setChanging(false);
    setSent(true);
    cooldown.start(res.data.resendIn || 60);
    setMessage({ text: `We have sent a 6-digit code to ${res.data.phone}.`, tone: "success" });
  }

  async function verify(current: string) {
    setMessage(null);
    setPending(true);
    const res = await apiPost<Status>("/me/phone/verify", { code: current });
    setPending(false);
    if (!res.success) {
      setCode("");
      setMessage({ text: res.error.message, tone: "error" });
      return;
    }
    toast.success("Mobile number verified.");
    router.replace("/account");
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <FormAlert message={message?.text} tone={message?.tone} />
      {changing ? (
        <form
          noValidate
          className="space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          <FormField id="phone" label="Mobile number" error={errors.phone}>
            <div className="flex">
              <span className="flex h-11 items-center rounded-l-lg border border-r-0 bg-muted px-3 text-sm text-muted-foreground">+91</span>
              <Input
                {...fieldAria("phone", errors.phone)}
                type="tel"
                inputMode="numeric"
                autoComplete="tel-national"
                maxLength={14}
                className="h-11 rounded-l-none"
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value);
                  setErrors({});
                }}
              />
            </div>
          </FormField>
          <SubmitButton pending={pending}>Send code</SubmitButton>
        </form>
      ) : (
        <>
          <p className="rounded-lg border bg-card px-4 py-3 text-sm">
            Mobile number <span className="font-semibold">{status.phone}</span>{" "}
            <button type="button" className="ml-1 text-primary underline-offset-2 hover:underline" onClick={() => setChanging(true)}>
              Change
            </button>
          </p>
          {sent ? (
            <form
              noValidate
              className="space-y-6"
              onSubmit={(e) => {
                e.preventDefault();
                void verify(code);
              }}
            >
              <div className="space-y-2">
                <label htmlFor="code" className="block text-center text-sm font-medium">6-digit code</label>
                <OtpField id="code" value={code} disabled={pending} onChange={setCode} onComplete={(v) => void verify(v)} />
              </div>
              <SubmitButton pending={pending}>Verify mobile number</SubmitButton>
              <div className="text-center text-sm text-muted-foreground">
                Didn&apos;t get the SMS?{" "}
                <Button type="button" variant="link" className="h-auto p-0 font-semibold" disabled={pending || cooldown.seconds > 0} onClick={() => void send()}>
                  {cooldown.seconds > 0 ? `Resend in ${cooldown.seconds}s` : "Resend code"}
                </Button>
              </div>
            </form>
          ) : (
            <Button type="button" className="h-11 w-full rounded-full" disabled={pending} onClick={() => void send()}>
              Send code by SMS
            </Button>
          )}
        </>
      )}
    </div>
  );
}
