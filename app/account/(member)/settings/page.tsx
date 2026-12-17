import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { AccountPageHeading } from "@/components/account/section-page";
import {
  BlockedList,
  ChangeEmailForm,
  ChangePasswordForm,
  DeleteAccountForm,
  DownloadData,
  EmailSettingsForm,
  LogoutAllDevices,
  ProfileVisibilityForm,
  SettingsCard,
} from "@/components/settings/settings-forms";
import { requireMemberPage } from "@/server/auth/page-guard";
import { db } from "@/server/db";
import { getEmailSettings } from "@/server/services/notification.service";
import { listBlocked } from "@/server/services/block.service";

export const metadata: Metadata = { title: "Account settings" };

const SECTIONS = [
  ["emails", "Email notifications"],
  ["visibility", "Profile visibility"],
  ["password", "Password"],
  ["email", "Email address"],
  ["devices", "Signed-in devices"],
  ["blocked", "Blocked members"],
  ["data", "Your data"],
  ["delete", "Delete account"],
] as const;

async function Settings() {
  const auth = await requireMemberPage();
  const [emails, account, blocked] = await Promise.all([
    getEmailSettings(auth.id),
    db.user.findUniqueOrThrow({ where: { id: auth.id }, select: { email: true, profile: { select: { status: true, pausedAt: true } } } }),
    listBlocked(auth.id),
  ]);
  return (
    <div className="grid gap-6 lg:grid-cols-[13rem_minmax(0,1fr)]">
      <nav aria-label="Settings sections" className="hidden lg:block">
        <ul className="sticky top-24 space-y-0.5 text-sm">
          {SECTIONS.map(([id, label]) => (
            <li key={id}>
              <a href={`#${id}`} className="block rounded-lg px-3 py-2 text-foreground/75 transition-colors hover:bg-muted hover:text-primary">
                {label}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <div className="space-y-5">
        <SettingsCard id="emails" title="Email notifications" intro="You always see these in the bell. Choose which ones also come by email.">
          <EmailSettingsForm initial={emails} />
        </SettingsCard>
        <SettingsCard id="visibility" title="Profile visibility" intro="Taking a break? Hide your profile for a while. Your interests, messages and membership are kept.">
          <ProfileVisibilityForm status={account.profile?.status ?? "DRAFT"} initialPaused={Boolean(account.profile?.pausedAt)} />
        </SettingsCard>
        <SettingsCard id="password" title="Password" intro="Changing it signs you out on every other device.">
          <ChangePasswordForm />
        </SettingsCard>
        <SettingsCard id="email" title="Email address" intro="We send a code to the new address to confirm it. Your old address is told about the change.">
          <ChangeEmailForm currentEmail={account.email} />
        </SettingsCard>
        <SettingsCard id="devices" title="Signed-in devices" intro="Signed in on a phone or computer you no longer use? Log out everywhere at once, including here.">
          <LogoutAllDevices />
        </SettingsCard>
        <SettingsCard id="blocked" title="Blocked members" intro="Members you blocked cannot see you or message you, and you do not see them.">
          <BlockedList initial={blocked} />
        </SettingsCard>
        <SettingsCard id="data" title="Your data" intro="Download a copy of everything we hold about you: account, profile, interests, messages, payments and more.">
          <DownloadData />
          <p className="mt-3 text-xs text-muted-foreground">
            See our <Link href="/privacy-policy" className="font-medium text-primary underline">Privacy Policy</Link> for how we use it.
          </p>
        </SettingsCard>
        <SettingsCard id="delete" title="Delete account" intro="Deletes your account and anonymises your personal details." danger>
          <DeleteAccountForm />
        </SettingsCard>
      </div>
    </div>
  );
}

export default function SettingsPage() {
  return (
    <>
      <AccountPageHeading eyebrow="Account" title="Account settings" intro="Notifications, privacy, sign-in details and your data." />
      <Suspense fallback={<div className="h-[40rem] animate-pulse rounded-2xl bg-muted" aria-hidden="true" />}>
        <Settings />
      </Suspense>
    </>
  );
}
