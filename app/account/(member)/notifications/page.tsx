import { Suspense } from "react";
import type { Metadata } from "next";
import { BellIcon } from "lucide-react";
import { AccountPageHeading } from "@/components/account/section-page";
import { EmptyState } from "@/components/account/bits";
import { NotificationList } from "@/components/account/notification-list";
import { requireMemberPage } from "@/server/auth/page-guard";
import { listNotifications } from "@/server/services/notification.service";

export const metadata: Metadata = { title: "Notifications" };

async function Notifications() {
  const auth = await requireMemberPage();
  const { items, nextBefore } = await listNotifications(auth.id);
  if (!items.length) {
    return (
      <EmptyState
        icon={BellIcon}
        title="No notifications yet"
        text="Interests, accepted interests, new messages and membership reminders appear here."
        action={{ href: "/matches", label: "See my matches" }}
      />
    );
  }
  return <NotificationList initial={items} nextBefore={nextBefore} />;
}

export default function NotificationsPage() {
  return (
    <>
      <AccountPageHeading
        eyebrow="Notifications"
        title="Notifications"
        intro="Choose which of these also reach you by email in Account settings."
      />
      <Suspense fallback={<div className="h-80 animate-pulse rounded-2xl bg-muted" aria-hidden="true" />}>
        <Notifications />
      </Suspense>
    </>
  );
}
