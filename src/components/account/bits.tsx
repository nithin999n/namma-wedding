import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Rangoli } from "@/components/brand/rangoli";
import { cn } from "@/lib/utils";

/** DRAFT → LIVE when the member publishes (no pre-approval); HIDDEN / BLOCKED only by the team or member reports. */
export type ProfileStatus = "DRAFT" | "LIVE" | "HIDDEN" | "BLOCKED";

const STATUS: Record<ProfileStatus, { label: string; className: string }> = {
  DRAFT: { label: "Not published", className: "bg-muted text-foreground/75 ring-border" },
  LIVE: { label: "Live", className: "bg-emerald-50 text-emerald-800 ring-emerald-200" },
  HIDDEN: { label: "Hidden", className: "bg-gold/20 text-[#6b5414] ring-gold/50" },
  BLOCKED: { label: "Disabled", className: "bg-red-50 text-red-800 ring-red-200" },
};

export function StatusBadge({ status, className }: { status: ProfileStatus; className?: string }) {
  const s = STATUS[status];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset",
        s.className,
        className,
      )}
    >
      <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />
      {s.label}
    </span>
  );
}

/** Friendly empty state with a single clear next step. */
export function EmptyState({
  icon: Icon,
  title,
  text,
  action,
  compact = false,
  className,
}: {
  icon: LucideIcon;
  title: string;
  text: string;
  action?: { href: string; label: string };
  compact?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "relative flex flex-col items-center overflow-hidden rounded-2xl border bg-card text-center",
        compact ? "px-6 py-8" : "px-6 py-14 sm:py-20",
        className,
      )}
    >
      <Rangoli
        className={cn(
          "nw-spin-slow pointer-events-none absolute text-gold opacity-[0.12]",
          compact ? "-top-24 size-64" : "-top-32 size-96",
        )}
      />
      <span className="relative flex size-14 items-center justify-center rounded-full bg-gold/15 text-primary ring-1 ring-gold/40">
        <Icon className="size-6" aria-hidden="true" />
      </span>
      <h2 className={cn("relative mt-5 font-semibold", compact ? "text-2xl" : "text-3xl")}>{title}</h2>
      <p className="relative mt-2 max-w-md text-sm leading-relaxed text-muted-foreground">{text}</p>
      {action ? (
        <Button asChild className="relative mt-6 h-11 rounded-full px-6">
          <Link href={action.href}>{action.label}</Link>
        </Button>
      ) : null}
    </div>
  );
}

/** "12 March 2027" */
export function formatDate(iso: string | Date): string {
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" }).format(
    typeof iso === "string" ? new Date(iso) : iso,
  );
}
