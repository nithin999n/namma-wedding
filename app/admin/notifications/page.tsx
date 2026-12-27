import { Suspense } from "react";
import type { Metadata } from "next";
import { z } from "zod";
import { AdminNotificationList } from "@/components/admin/admin-bell";
import { Pagination } from "@/components/members/pagination";
import { parseQuery } from "@/lib/validation/admin";
import { requireAdminPage } from "@/server/auth/page-guard";
import { listAdminNotifications } from "@/server/services/admin-notification.service";

export const metadata: Metadata = { title: "Notifications" };

const schema = z.object({ page: z.coerce.number().int().min(1).max(10_000).catch(1).default(1) });

async function List({ searchParams }: { searchParams: PageProps<"/admin/notifications">["searchParams"] }) {
  const admin = await requireAdminPage();
  const r = await listAdminNotifications(admin.id, parseQuery(schema, await searchParams).page);
  return (
    <div className="max-w-3xl">
      <AdminNotificationList key={r.items[0]?.id ?? "none"} initial={r.items} />
      <Pagination basePath="/admin/notifications" params={{}} page={r.page} pageCount={r.pageCount} total={r.total} what="notifications" />
    </div>
  );
}

export default function AdminNotificationsPage(props: PageProps<"/admin/notifications">) {
  return (
    <>
      <div>
        <h1 className="text-4xl font-semibold">Notifications</h1>
        <p className="mt-1 text-sm text-muted-foreground">Unread reports stay on top until you open them or mark them as read.</p>
      </div>
      <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-muted" aria-hidden="true" />}>
        <List searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}
