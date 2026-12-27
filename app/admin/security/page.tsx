import { Suspense } from "react";
import type { Metadata } from "next";
import { SecurityActions } from "@/components/admin/security-actions";
import { ADMIN_IDLE_MINUTES } from "@/lib/admin-rules";
import { requireAdminPage } from "@/server/auth/page-guard";
import { securityOverview } from "@/server/services/two-factor.service";

export const metadata: Metadata = { title: "Security" };

const dateTime = (iso: string) => new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(new Date(iso));

async function Security() {
  const admin = await requireAdminPage();
  const s = await securityOverview(admin.id);
  return (
    <>
      <section aria-labelledby="authenticator-title" className="space-y-4 rounded-2xl border bg-card p-5 sm:p-6">
        <div>
          <h2 id="authenticator-title" className="text-2xl font-semibold">Authenticator app</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {admin.email} · on since {s.setUpAt ? dateTime(s.setUpAt) : "—"} · {s.backupCodesLeft} of 10 backup codes left
          </p>
          {s.backupCodesLeft < 3 ? <p className="mt-2 text-sm font-semibold text-destructive">You are running out of backup codes. Make new ones.</p> : null}
        </div>
        <SecurityActions />
      </section>
      <div className="grid gap-6 lg:grid-cols-2">
        <section aria-labelledby="devices-title" className="rounded-2xl border bg-card p-5 sm:p-6">
          <h2 id="devices-title" className="text-2xl font-semibold">Devices you have used</h2>
          <ul className="mt-3 divide-y text-sm">
            {s.devices.map((d) => (
              <li key={d.id} className="py-2.5">
                <p className="font-medium">{d.label}</p>
                <p className="text-xs text-muted-foreground">First used {dateTime(d.firstSeenAt)} · last login {dateTime(d.lastSeenAt)}{d.ip ? ` · IP ${d.ip}` : ""}</p>
              </li>
            ))}
          </ul>
        </section>
        <section aria-labelledby="logins-title" className="rounded-2xl border bg-card p-5 sm:p-6">
          <h2 id="logins-title" className="text-2xl font-semibold">Your recent logins</h2>
          <ul className="mt-3 divide-y text-sm">
            {s.logins.map((l) => (
              <li key={l.id} className="flex flex-wrap justify-between gap-x-4 py-2.5">
                <span className="font-medium">{dateTime(l.createdAt)}</span>
                <span className="text-muted-foreground">{l.device ?? "Unknown device"}{l.ip ? ` · ${l.ip}` : ""}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
      <p className="text-sm text-muted-foreground">
        If you see a login that was not you, change your password with “Forgot password” on the login page: it logs out every device.
      </p>
    </>
  );
}

export default function AdminSecurityPage() {
  return (
    <>
      <div>
        <h1 className="text-4xl font-semibold">Login and security</h1>
        <p className="mt-1 text-sm text-muted-foreground">You are logged out after {ADMIN_IDLE_MINUTES} minutes without activity.</p>
      </div>
      <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-muted" aria-hidden="true" />}>
        <Security />
      </Suspense>
    </>
  );
}
