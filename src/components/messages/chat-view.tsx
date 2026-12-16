"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeftIcon, CheckCheckIcon, CheckIcon, ClockIcon, FlagIcon, LockIcon, SendHorizonalIcon, ShieldCheckIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Avatar } from "@/components/messages/avatar";
import { ReportMessageDialog } from "@/components/messages/report-message";
import { BlockMember } from "@/components/members/block-member";
import { useMemberCounts } from "@/components/account/member-counts";
import { apiPost, apiRequest } from "@/lib/api-client";
import { MESSAGE_MAX } from "@/lib/validation/account";
import { clockTime, dayLabel, sameDay } from "@/lib/time";
import { cn } from "@/lib/utils";
import type { ChatMessage, Thread } from "@/server/services/message.service";

const POLL_MS = 4_000;

interface Shown extends ChatMessage {
  /** Still on its way to the server. */
  pending?: boolean;
}

function mergeById(list: Shown[], more: ChatMessage[]): Shown[] {
  const byId = new Map(list.map((m) => [m.id, m]));
  for (const m of more) byId.set(m.id, m);
  return [...byId.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
}

/** One conversation: messages (polled every few seconds), "Seen", sending, reporting a message and blocking. */
export function ChatView({ profileCode, initial }: { profileCode: string; initial: Thread }) {
  const { refresh: refreshCounts } = useMemberCounts();
  const [thread, setThread] = useState(initial);
  const [messages, setMessages] = useState<Shown[]>(initial.messages);
  const [hasEarlier, setHasEarlier] = useState(initial.hasEarlier);
  const [gone, setGone] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [reporting, setReporting] = useState<ChatMessage | null>(null);
  const [loadingEarlier, setLoadingEarlier] = useState(false);

  const scroller = useRef<HTMLDivElement>(null);
  const nearBottom = useRef(true);
  const keepOffset = useRef<number | null>(null);
  const since = useRef<string>(initial.messages.at(-1)?.createdAt ?? new Date().toISOString());

  const other = thread.other;

  // Stay at the bottom when new messages arrive (unless the member scrolled up to read), and keep the position
  // when older messages are added above.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    if (keepOffset.current !== null) {
      el.scrollTop = el.scrollHeight - keepOffset.current;
      keepOffset.current = null;
    } else if (nearBottom.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages]);

  const poll = useCallback(async () => {
    if (document.visibilityState === "hidden") return;
    const res = await apiRequest<Thread>(`/conversations/${profileCode}?after=${encodeURIComponent(since.current)}`, { method: "GET" });
    if (!res.success) {
      if (res.error.code === "NOT_FOUND") setGone(true);
      return;
    }
    const t = res.data;
    setThread((prev) => ({ ...prev, cannotSend: t.cannotSend, contactFilter: t.contactFilter, started: t.started, otherLastReadAt: t.otherLastReadAt }));
    if (t.messages.length) {
      since.current = t.messages.at(-1)!.createdAt;
      if (t.messages.some((m) => !m.fromMe)) refreshCounts();
    }
    setMessages((prev) => {
      const merged = mergeById(prev.filter((m) => !m.pending || !t.messages.some((x) => x.body === m.body && x.fromMe)), t.messages);
      // "Seen" for my messages follows the other member's last read time.
      const seenUntil = t.otherLastReadAt;
      return merged.map((m) => (m.fromMe && !m.pending ? { ...m, seen: seenUntil !== null && seenUntil >= m.createdAt } : m));
    });
  }, [profileCode, refreshCounts]);

  useEffect(() => {
    refreshCounts();
    const timer = window.setInterval(() => void poll(), POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") void poll();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [poll, refreshCounts]);

  async function loadEarlier() {
    const first = messages.find((m) => !m.pending);
    if (!first) return;
    setLoadingEarlier(true);
    const res = await apiRequest<Thread>(`/conversations/${profileCode}?before=${encodeURIComponent(first.createdAt)}&read=0`, { method: "GET" });
    setLoadingEarlier(false);
    if (!res.success) return;
    keepOffset.current = scroller.current ? scroller.current.scrollHeight - scroller.current.scrollTop : null;
    setHasEarlier(res.data.hasEarlier);
    setMessages((prev) => mergeById(prev, res.data.messages));
  }

  async function send() {
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    setError(null);
    const temp: Shown = { id: `pending-${Date.now()}`, fromMe: true, body, createdAt: new Date().toISOString(), seen: false, pending: true };
    nearBottom.current = true;
    setMessages((prev) => [...prev, temp]);
    setText("");
    const res = await apiPost<ChatMessage>(`/conversations/${profileCode}/messages`, { body });
    setSending(false);
    if (!res.success) {
      setMessages((prev) => prev.filter((m) => m.id !== temp.id));
      setText(body);
      setError(res.error.fields?.body ?? res.error.message);
      if (res.error.code === "NOT_FOUND") setGone(true);
      return;
    }
    since.current = res.data.createdAt;
    setThread((prev) => ({ ...prev, started: true, cannotSend: null }));
    setMessages((prev) => mergeById(prev.filter((m) => m.id !== temp.id), [res.data]));
  }

  const lastMine = [...messages].reverse().find((m) => m.fromMe);

  return (
    <div className="flex h-[calc(100dvh-12.5rem)] min-h-[26rem] flex-col overflow-hidden rounded-2xl border bg-card md:h-[calc(100dvh-13.5rem)] lg:h-[calc(100dvh-10.5rem)]">
      {/* Header */}
      <header className="flex items-center gap-3 border-b bg-background/60 px-3 py-2.5 sm:px-4">
        <Link href="/account/messages" aria-label="All messages" className="inline-flex size-9 items-center justify-center rounded-full hover:bg-muted">
          <ArrowLeftIcon className="size-5" aria-hidden="true" />
        </Link>
        <Avatar name={other.firstName} photo={other.photo} className="size-10" />
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-heading text-xl leading-tight font-semibold">{other.firstName}</h1>
          <Link href={`/profile/${other.profileCode}`} className="text-xs font-semibold text-primary hover:underline">
            {other.profileCode} · View profile
          </Link>
        </div>
        <BlockMember profileCode={other.profileCode} name={other.firstName} after="/account/messages" />
      </header>

      {/* Messages */}
      <div
        ref={scroller}
        onScroll={(e) => {
          const el = e.currentTarget;
          nearBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
        }}
        className="flex-1 space-y-1 overflow-y-auto overscroll-contain bg-[radial-gradient(circle_at_top,color-mix(in_oklab,var(--gold)_7%,transparent),transparent_55%)] px-3 py-4 sm:px-5"
        role="log"
        aria-live="polite"
        aria-label={`Conversation with ${other.firstName}`}
      >
        {hasEarlier ? (
          <div className="pb-3 text-center">
            <Button type="button" variant="outline" size="sm" disabled={loadingEarlier} onClick={() => void loadEarlier()} className="rounded-full">
              {loadingEarlier ? "Loading…" : "Show earlier messages"}
            </Button>
          </div>
        ) : null}
        {!messages.length ? (
          <div className="mx-auto mt-6 max-w-sm space-y-2 rounded-2xl border border-gold/40 bg-background/80 p-5 text-center text-sm text-muted-foreground">
            <ShieldCheckIcon className="mx-auto size-6 text-primary" aria-hidden="true" />
            <p className="font-medium text-foreground">Say namaskara to {other.firstName}</p>
            <p>Be respectful, and never send money or bank details to anyone you meet online.</p>
          </div>
        ) : null}
        {messages.map((m, i) => {
          const prev = messages[i - 1];
          const newDay = !prev || !sameDay(prev.createdAt, m.createdAt);
          const grouped = prev && !newDay && prev.fromMe === m.fromMe;
          return (
            <div key={m.id}>
              {newDay ? (
                <p className="my-3 text-center">
                  <span className="rounded-full bg-muted px-3 py-1 text-[0.7rem] font-semibold text-muted-foreground">{dayLabel(m.createdAt)}</span>
                </p>
              ) : null}
              <div className={cn("group nw-bubble flex items-end gap-1.5", m.fromMe ? "justify-end" : "justify-start", !grouped && "mt-2.5")}>
                {!m.fromMe ? null : <span className="w-7 shrink-0" aria-hidden="true" />}
                <div
                  className={cn(
                    "max-w-[80%] rounded-2xl px-3.5 py-2 text-[0.95rem] leading-relaxed shadow-sm sm:max-w-[70%]",
                    m.fromMe ? "rounded-br-md bg-primary text-primary-foreground" : "rounded-bl-md border bg-background text-foreground",
                    m.pending && "opacity-70",
                  )}
                >
                  <p className="break-words whitespace-pre-wrap">{m.body}</p>
                  <p className={cn("mt-0.5 flex items-center justify-end gap-1 text-[0.65rem]", m.fromMe ? "text-primary-foreground/70" : "text-muted-foreground")}>
                    {clockTime(m.createdAt)}
                    {m.fromMe ? (
                      m.pending ? (
                        <ClockIcon className="size-3" aria-label="Sending" />
                      ) : m.seen ? (
                        <CheckCheckIcon className="size-3.5 text-gold-soft" aria-label="Seen" />
                      ) : (
                        <CheckIcon className="size-3.5" aria-label="Sent" />
                      )
                    ) : null}
                  </p>
                </div>
                {!m.fromMe ? (
                  <button
                    type="button"
                    onClick={() => setReporting(m)}
                    aria-label="Report this message"
                    className="inline-flex size-7 shrink-0 items-center justify-center rounded-full text-muted-foreground/60 transition-opacity hover:bg-muted hover:text-destructive focus-visible:opacity-100 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100"
                  >
                    <FlagIcon className="size-3.5" aria-hidden="true" />
                  </button>
                ) : (
                  <span className="w-0" aria-hidden="true" />
                )}
              </div>
              {lastMine && m.id === lastMine.id && !m.pending ? (
                <p className="mt-0.5 pr-1 text-right text-[0.7rem] font-medium text-muted-foreground">{m.seen ? "Seen" : "Sent"}</p>
              ) : null}
            </div>
          );
        })}
      </div>

      {/* Composer */}
      <footer className="border-t bg-background/70 p-3 sm:p-4">
        {gone ? (
          <p className="text-center text-sm text-muted-foreground">
            {other.firstName} is no longer available, so you cannot send messages.
          </p>
        ) : thread.cannotSend ? (
          <div className="flex flex-col items-center gap-2 text-center text-sm text-muted-foreground sm:flex-row sm:justify-between sm:text-left">
            <p className="flex items-start gap-2">
              <LockIcon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
              {thread.cannotSend.message}
            </p>
            {thread.cannotSend.reason === "PAID_TO_START" ? (
              <Button asChild className="h-10 shrink-0 rounded-full px-5">
                <Link href="/plans">See plans</Link>
              </Button>
            ) : thread.cannotSend.reason === "OWN_PROFILE" ? (
              <Button asChild variant="outline" className="h-10 shrink-0 rounded-full px-5">
                <Link href="/account/settings#visibility">My settings</Link>
              </Button>
            ) : null}
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
            className="space-y-1.5"
          >
            <div className="flex items-end gap-2">
              <label htmlFor="chat-input" className="sr-only">
                Message to {other.firstName}
              </label>
              <textarea
                id="chat-input"
                value={text}
                onChange={(e) => {
                  setText(e.target.value);
                  if (error) setError(null);
                }}
                onKeyDown={(e) => {
                  // Enter sends on a keyboard; Shift+Enter (and the phone's return key on mobile) adds a line.
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia("(pointer: fine)").matches) {
                    e.preventDefault();
                    void send();
                  }
                }}
                rows={1}
                maxLength={MESSAGE_MAX}
                placeholder="Write a message…"
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? "chat-error" : thread.contactFilter ? "chat-hint" : undefined}
                className="field-sizing-content max-h-36 min-h-11 flex-1 resize-none rounded-2xl border bg-card px-4 py-2.5 text-[0.95rem] outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive"
              />
              <Button type="submit" disabled={sending || !text.trim()} aria-label="Send" className="size-11 shrink-0 rounded-full p-0">
                <SendHorizonalIcon className="size-5" aria-hidden="true" />
              </Button>
            </div>
            {error ? (
              <p id="chat-error" role="alert" className="text-xs font-medium text-destructive">
                {error}
              </p>
            ) : thread.contactFilter ? (
              <p id="chat-hint" className="text-[0.7rem] text-muted-foreground">
                Free members cannot share phone numbers, email addresses or links in messages.
              </p>
            ) : text.length > MESSAGE_MAX - 150 ? (
              <p className="text-right text-[0.7rem] text-muted-foreground">{MESSAGE_MAX - text.length} characters left</p>
            ) : null}
          </form>
        )}
      </footer>

      {reporting ? (
        <ReportMessageDialog
          message={reporting}
          name={other.firstName}
          onClose={(sent) => {
            setReporting(null);
            if (sent) toast.success("Thank you. Our team will look into it.");
          }}
        />
      ) : null}
    </div>
  );
}
