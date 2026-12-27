import { Suspense } from "react";
import type { Metadata } from "next";
import { AuthCard } from "@/components/auth/auth-card";
import { TwoFactorForm } from "@/components/auth/two-factor-form";
import { requirePendingAdminPage } from "@/server/auth/page-guard";
import { hasTwoFactor } from "@/server/services/two-factor.service";

export const metadata: Metadata = { title: "Admin verification", robots: { index: false, follow: false } };

/** Between an admin's password and the admin panel: set up the authenticator (first login) or enter its code. */
async function Step() {
  const admin = await requirePendingAdminPage();
  const ready = await hasTwoFactor(admin.id);
  return (
    <AuthCard
      title={ready ? "Enter your code" : "Protect your admin login"}
      subtitle={ready ? `Open your authenticator app and enter the 6-digit code for ${admin.email}.` : "Admin accounts need an authenticator app. You set it up once; after that each login asks for its code."}
    >
      <TwoFactorForm mode={ready ? "CODE" : "SETUP"} />
    </AuthCard>
  );
}

export default function TwoFactorPage() {
  return (
    <Suspense fallback={<div className="h-96 w-full max-w-md animate-pulse rounded-3xl bg-muted" aria-hidden="true" />}>
      <Step />
    </Suspense>
  );
}
