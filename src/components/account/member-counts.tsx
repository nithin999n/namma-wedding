"use client";

import { Suspense, createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { apiRequest } from "@/lib/api-client";
import type { UnreadCounts } from "@/server/services/notification.service";

const POLL_MS = 20_000;

interface CountsValue extends UnreadCounts {
  /** Ask for fresh counts now (after reading a conversation or the notifications). */
  refresh: () => void;
}

const CountsContext = createContext<CountsValue>({ notifications: 0, messages: 0, refresh: () => undefined });

/**
 * Polls the unread counts for the bell and the Messages tab every 20 seconds while the tab is visible, and
 * at once when the member comes back to the tab or moves to another page.
 */
export function MemberCountsProvider({ children }: { children: React.ReactNode }) {
  const [counts, setCounts] = useState<UnreadCounts>({ notifications: 0, messages: 0 });
  const inFlight = useRef(false);

  const refresh = useCallback(() => {
    if (inFlight.current || document.visibilityState === "hidden") return;
    inFlight.current = true;
    void apiRequest<UnreadCounts>("/notifications/summary", { method: "GET" }).then((res) => {
      inFlight.current = false;
      if (res.success) setCounts(res.data);
    });
  }, []);

  useEffect(() => {
    const timer = window.setInterval(refresh, POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh]);

  const value = useMemo(() => ({ ...counts, refresh }), [counts, refresh]);
  return (
    <CountsContext.Provider value={value}>
      {/* Reading the URL needs a Suspense boundary so pages with a dynamic ID can still be prerendered. */}
      <Suspense fallback={null}>
        <RefreshOnNavigate refresh={refresh} />
      </Suspense>
      {children}
    </CountsContext.Provider>
  );
}

function RefreshOnNavigate({ refresh }: { refresh: () => void }) {
  const pathname = usePathname();
  useEffect(() => {
    refresh();
  }, [pathname, refresh]);
  return null;
}

export function useMemberCounts(): CountsValue {
  return useContext(CountsContext);
}

/** A small count bubble ("9+" above nine). Renders nothing for zero. */
export function CountBadge({ count, className = "" }: { count: number; className?: string }) {
  if (count <= 0) return null;
  return (
    <span
      className={`nw-pop inline-flex min-w-[1.15rem] items-center justify-center rounded-full bg-primary px-1 text-[0.65rem] leading-[1.15rem] font-bold text-primary-foreground ring-2 ring-background ${className}`}
    >
      {count > 9 ? "9+" : count}
      <span className="sr-only"> unread</span>
    </span>
  );
}
