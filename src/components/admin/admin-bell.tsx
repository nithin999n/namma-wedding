"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BadgeIndianRupeeIcon, BellIcon, BookHeartIcon, CircleAlertIcon, EyeOffIcon, FlagIcon, GemIcon, HeartHandshakeIcon, MonitorSmartphoneIcon, UserPlusIcon, type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ADMIN_POLL_MS } from "@/lib/admin-rules";
import { apiPost, apiRequest } from "@/lib/api-client";
import { ErrorCode } from "@/lib/api-types";
import { timeAgo } from "@/lib/time";
import { cn } from "@/lib/utils";
import type { AdminBellSummary } from "@/server/services/admin-notification.service";
import type { NotificationItem } from "@/server/services/notification.service";

const ICONS: Partial<Record<NotificationItem["type"], LucideIcon>> = {
  ADMIN_REPORT: FlagIcon,
  ADMIN_AUTO_HIDDEN: EyeOffIcon,
  ADMIN_NEW_MEMBER: UserPlusIcon,
  ADMIN_PAYMENT: BadgeIndianRupeeIcon,
  ADMIN_PAYMENT_FAILED: CircleAlertIcon,
  ADMIN_NEW_DEVICE: MonitorSmartphoneIcon,
  ADMIN_NEW_MATCH: HeartHandshakeIcon,
  ADMIN_ENGAGED: GemIcon,
  ADMIN_STORY: BookHeartIcon,
};
const URGENT: string[] = ["ADMIN_REPORT", "ADMIN_AUTO_HIDDEN"];

/** Ask the bell to count again now (after something was marked read elsewhere on the page). */
const REFRESH_EVENT = "nw-admin-bell";
const refreshBell = () => window.dispatchEvent(new Event(REFRESH_EVENT));

/** Unread count every few seconds while the tab is visible. These checks do not keep the admin session alive; when
 *  it has ended, the page goes to the login screen so member details do not stay on an unattended screen. */
export function AdminBell() {
  const pathname = usePathname();
  const [counts, setCounts] = useState<AdminBellSummary>({ unread: 0, urgent: 0 });
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[] | null>(null);
  const last = useRef<AdminBellSummary | null>(null);
  const root = useRef<HTMLDivElement>(null);

  const poll = useCallback(async () => {
    const res = await apiRequest<AdminBellSummary>("/admin/notifications/summary", { method: "GET" });
    if (!res.success) {
      if (res.error.code === ErrorCode.UNAUTHENTICATED) window.location.replace("/login?session=expired");
      return;
    }
    if (last.current && res.data.urgent > last.current.urgent) toast.warning("A new report has come in. Open the bell to see it.");
    last.current = res.data;
    setCounts(res.data);
  }, []);

  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === "visible") void poll();
    };
    const first = window.setTimeout(tick, 0);
    const timer = window.setInterval(tick, ADMIN_POLL_MS);
    document.addEventListener("visibilitychange", tick);
    window.addEventListener(REFRESH_EVENT, tick);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
      window.removeEventListener(REFRESH_EVENT, tick);
    };
  }, [poll]);

  // Close on Escape or a tap outside.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  async function toggle() {
    if (open) return setOpen(false);
    setOpen(true);
    const res = await apiRequest<{ items: NotificationItem[] }>("/admin/notifications", { method: "GET" });
    if (res.success) setItems(res.data.items);
  }

  return (
    <div ref={root} className="relative">
      <button
        type="button"
        onClick={() => void toggle()}
        aria-expanded={open}
        aria-haspopup="true"
        aria-label={`Notifications, ${counts.unread} unread${counts.urgent ? `, ${counts.urgent} about reports` : ""}`}
        className="relative inline-flex size-11 items-center justify-center rounded-full text-foreground/80 transition-colors hover:bg-secondary hover:text-primary focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        <BellIcon className="size-5" aria-hidden="true" />
        {counts.unread > 0 ? (
          <span
            className={cn(
              "nw-pop absolute top-1 right-0.5 min-w-5 rounded-full px-1 text-center text-[0.65rem] leading-5 font-bold ring-2 ring-background",
              counts.urgent ? "bg-destructive text-white" : "bg-primary text-primary-foreground",
            )}
          >
            {counts.unread > 99 ? "99+" : counts.unread}
          </span>
        ) : null}
      </button>
      {open ? (
        <div className="nw-bubble fixed inset-x-3 top-16 z-50 max-h-[75dvh] overflow-y-auto rounded-2xl border bg-card p-3 shadow-2xl sm:absolute sm:inset-x-auto sm:top-12 sm:right-0 sm:w-[26rem]">
          <h2 className="px-1 pb-2 text-xl font-semibold">Notifications</h2>
          {items === null ? (
            <p className="px-1 py-6 text-center text-sm text-muted-foreground">Loading…</p>
          ) : (
            <AdminNotificationList key={`${pathname}-${items[0]?.id ?? "none"}`} initial={items.slice(0, 12)} onOpen={() => setOpen(false)} />
          )}
          <Link href="/admin/notifications" onClick={() => setOpen(false)} className="mt-3 block rounded-full border py-2.5 text-center text-sm font-semibold text-primary hover:border-gold/60">
            See all
          </Link>
        </div>
      ) : null}
    </div>
  );
}

/** Tap one to open what it is about (marks it read), or mark one / all as read. Unread reports come first. */
export function AdminNotificationList({ initial, onOpen }: { initial: NotificationItem[]; onOpen?: () => void }) {
  const router = useRouter();
  const [items, setItems] = useState(initial);
  const unread = items.some((n) => !n.read);

  async function mark(ids: string[] | "ALL") {
    setItems((list) => list.map((n) => (ids === "ALL" || ids.includes(n.id) ? { ...n, read: true } : n)));
    await apiPost("/admin/notifications/read", ids === "ALL" ? { all: true } : { ids });
    refreshBell();
  }

  if (!items.length) return <p className="px-1 py-8 text-center text-sm text-muted-foreground">Nothing yet. Reports, new members, payments and matches appear here.</p>;
  return (
    <div className="space-y-2">
      {unread ? (
        <div className="flex justify-end">
          <Button type="button" variant="outline" size="sm" className="h-9 rounded-full px-4" onClick={() => void mark("ALL")}>Mark all as read</Button>
        </div>
      ) : null}
      <ul className="divide-y overflow-hidden rounded-xl border bg-background">
        {items.map((n) => {
          const Icon = ICONS[n.type] ?? HeartHandshakeIcon;
          const urgent = URGENT.includes(n.type) && !n.read;
          return (
            <li key={n.id} className={cn("flex items-start gap-1", urgent ? "bg-destructive/5" : !n.read && "bg-gold/[0.08]")}>
              <Link
                href={n.link}
                onClick={(e) => {
                  e.preventDefault();
                  if (!n.read) void mark([n.id]);
                  onOpen?.();
                  router.push(n.link);
                }}
                className="flex min-w-0 flex-1 items-start gap-3 px-3 py-3 transition-colors hover:bg-secondary/60 focus-visible:bg-secondary/60 focus-visible:outline-none"
              >
                <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-full", urgent ? "bg-destructive/10 text-destructive" : n.read ? "bg-muted text-muted-foreground" : "bg-gold/20 text-primary")}>
                  <Icon className="size-4" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className={cn("block text-sm break-words", n.read ? "text-foreground/80" : "font-semibold")}>
                    {!n.read ? <span className="sr-only">Unread: </span> : null}
                    {n.title}
                  </span>
                  {n.body ? <span className="block text-sm text-muted-foreground">{n.body}</span> : null}
                  <span suppressHydrationWarning className="mt-0.5 block text-xs text-muted-foreground">{timeAgo(n.createdAt)}</span>
                </span>
              </Link>
              {!n.read ? (
                <button type="button" onClick={() => void mark([n.id])} className="m-2 min-h-9 shrink-0 rounded-full px-2.5 text-xs font-semibold text-primary hover:bg-secondary">
                  Mark read
                </button>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
