"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BellIcon, CrownIcon, EyeIcon, GemIcon, HeartHandshakeIcon, HeartIcon, MessageCircleIcon, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useMemberCounts } from "@/components/account/member-counts";
import { apiPost, apiRequest } from "@/lib/api-client";
import { timeAgo } from "@/lib/time";
import { cn } from "@/lib/utils";
import type { NotificationItem } from "@/server/services/notification.service";

const ICONS: Partial<Record<NotificationItem["type"], LucideIcon>> = {
  INTEREST_RECEIVED: HeartIcon,
  INTEREST_ACCEPTED: HeartHandshakeIcon,
  MATCH_UPDATE: GemIcon,
  NEW_MESSAGE: MessageCircleIcon,
  PROFILE_VIEWED: EyeIcon,
  MEMBERSHIP_EXPIRING: CrownIcon,
  MEMBERSHIP_EXPIRED: CrownIcon,
};

/** The bell's list: tap one to open it (marks it read), or mark everything read. "Show older" loads 30 more. */
export function NotificationList({ initial, nextBefore }: { initial: NotificationItem[]; nextBefore: string | null }) {
  const router = useRouter();
  const { refresh } = useMemberCounts();
  const [items, setItems] = useState(initial);
  const [cursor, setCursor] = useState(nextBefore);
  const [loading, setLoading] = useState(false);
  const unread = items.filter((n) => !n.read).length;

  async function markAll() {
    setItems((list) => list.map((n) => ({ ...n, read: true })));
    await apiPost("/notifications/read", { all: true });
    refresh();
  }

  async function open(n: NotificationItem) {
    if (!n.read) {
      setItems((list) => list.map((x) => (x.id === n.id ? { ...x, read: true } : x)));
      void apiPost("/notifications/read", { ids: [n.id] }).then(refresh);
    }
    router.push(n.link);
  }

  async function more() {
    if (!cursor) return;
    setLoading(true);
    const res = await apiRequest<{ items: NotificationItem[]; nextBefore: string | null }>(`/notifications?before=${encodeURIComponent(cursor)}`, { method: "GET" });
    setLoading(false);
    if (!res.success) return;
    setItems((list) => [...list, ...res.data.items]);
    setCursor(res.data.nextBefore);
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">{unread ? `${unread} unread` : "You are all caught up."}</p>
        {unread ? (
          <Button type="button" variant="outline" size="sm" onClick={() => void markAll()} className="rounded-full">
            Mark all as read
          </Button>
        ) : null}
      </div>
      <ul className="divide-y overflow-hidden rounded-2xl border bg-card">
        {items.map((n, i) => {
          const Icon = ICONS[n.type] ?? BellIcon;
          return (
            <li key={n.id} className="nw-bubble" style={{ animationDelay: `${Math.min(i, 10) * 25}ms` }}>
              <Link
                href={n.link}
                onClick={(e) => {
                  e.preventDefault();
                  void open(n);
                }}
                className={cn(
                  "flex items-start gap-3.5 px-4 py-3.5 transition-colors hover:bg-secondary/60 focus-visible:bg-secondary/60 focus-visible:outline-none sm:px-5",
                  !n.read && "bg-gold/[0.08]",
                )}
              >
                <span
                  className={cn(
                    "mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-full ring-1",
                    n.read ? "bg-muted text-muted-foreground ring-border" : "bg-gold/15 text-primary ring-gold/40",
                  )}
                >
                  <Icon className="size-5" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className={cn("block text-sm", n.read ? "text-foreground/80" : "font-semibold text-foreground")}>
                    {!n.read ? <span className="sr-only">Unread: </span> : null}
                    {n.title}
                  </span>
                  {n.body ? <span className="mt-0.5 block text-sm text-muted-foreground">{n.body}</span> : null}
                  <span suppressHydrationWarning className="mt-1 block text-xs text-muted-foreground">{timeAgo(n.createdAt)}</span>
                </span>
                {!n.read ? <span className="mt-2 size-2.5 shrink-0 rounded-full bg-primary" aria-hidden="true" /> : null}
              </Link>
            </li>
          );
        })}
      </ul>
      {cursor ? (
        <div className="text-center">
          <Button type="button" variant="outline" disabled={loading} onClick={() => void more()} className="rounded-full">
            {loading ? "Loading…" : "Show older"}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
