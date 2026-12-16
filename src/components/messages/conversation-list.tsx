"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CheckCheckIcon } from "lucide-react";
import { Avatar } from "@/components/messages/avatar";
import { CountBadge } from "@/components/account/member-counts";
import { apiRequest } from "@/lib/api-client";
import { listTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import type { ConversationSummary } from "@/server/services/message.service";

const POLL_MS = 15_000;

/** The member's conversations, refreshed every 15 seconds while the page is open. */
export function ConversationList({ initial }: { initial: ConversationSummary[] }) {
  const [items, setItems] = useState(initial);

  useEffect(() => {
    const load = () => {
      if (document.visibilityState === "hidden") return;
      void apiRequest<ConversationSummary[]>("/conversations", { method: "GET" }).then((res) => {
        if (res.success) setItems(res.data);
      });
    };
    const timer = window.setInterval(load, POLL_MS);
    document.addEventListener("visibilitychange", load);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, []);

  return (
    <ul className="divide-y overflow-hidden rounded-2xl border bg-card">
      {items.map((c, i) => {
        const unread = c.unread > 0;
        const body = (
          <>
            <Avatar name={c.firstName} photo={c.card?.photo ?? null} className={cn(!c.card && "opacity-50 grayscale")} />
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline justify-between gap-3">
                <span className={cn("truncate text-base", unread ? "font-bold" : "font-semibold")}>
                  {c.firstName}
                  <span className="ml-1.5 text-[0.7rem] font-semibold tracking-wide text-muted-foreground">{c.profileCode}</span>
                </span>
                <span className={cn("shrink-0 text-xs", unread ? "font-semibold text-primary" : "text-muted-foreground")}>
                  {c.lastMessage ? listTime(c.lastMessage.createdAt) : listTime(c.lastMessageAt)}
                </span>
              </span>
              <span className="mt-0.5 flex items-center justify-between gap-3">
                <span className={cn("truncate text-sm", unread ? "font-medium text-foreground" : "text-muted-foreground")}>
                  {!c.card ? (
                    <em>This member is no longer available</em>
                  ) : c.lastMessage ? (
                    <>
                      {c.lastMessage.fromMe ? (
                        <CheckCheckIcon className="mr-1 inline size-3.5 align-[-2px] text-muted-foreground" aria-label="You:" />
                      ) : null}
                      {c.lastMessage.body}
                    </>
                  ) : (
                    "No messages yet"
                  )}
                </span>
                <CountBadge count={c.unread} />
              </span>
            </span>
          </>
        );
        return (
          <li key={c.profileCode} className="nw-bubble" style={{ animationDelay: `${Math.min(i, 8) * 30}ms` }}>
            {c.card ? (
              <Link
                href={`/account/messages/${c.profileCode}`}
                className={cn(
                  "flex items-center gap-3.5 px-4 py-3.5 transition-colors hover:bg-secondary/60 focus-visible:bg-secondary/60 focus-visible:outline-none sm:px-5",
                  unread && "bg-gold/[0.07]",
                )}
              >
                {body}
              </Link>
            ) : (
              <div className="flex items-center gap-3.5 px-4 py-3.5 sm:px-5">{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
