import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthCard } from "@/components/auth/auth-card";
import { VerifyPhoneForm } from "@/components/auth/verify-phone-form";
import { requireMemberPage } from "@/server/auth/page-guard";
import { getPhoneStatus } from "@/server/services/phone.service";

export const metadata: Metadata = { title: "Verify your mobile number", robots: { index: false, follow: false } };

async function Content() {
  const auth = await requireMemberPage({ allowUnverifiedPhone: true });
  const status = await getPhoneStatus(auth.id);
  // Nothing to do while SMS verification is switched off, or once the number is verified.
  if (!status.smsEnabled || status.verified) redirect("/account");
  return (
    <AuthCard title="Verify your mobile number" subtitle="One more step: we'll send a 6-digit code by SMS. Your number is never shown publicly.">
      <VerifyPhoneForm initial={{ phone: status.phone, verified: status.verified, resendIn: status.resendIn }} />
    </AuthCard>
  );
}

export default function VerifyPhonePage() {
  return (
    <main className="flex min-h-svh items-center justify-center bg-background px-5 py-16">
      <Suspense fallback={<div className="h-96 w-full max-w-md animate-pulse rounded-3xl bg-muted" aria-hidden="true" />}>
        <Content />
      </Suspense>
    </main>
  );
}
