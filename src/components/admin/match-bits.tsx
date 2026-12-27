import { MATCH_END_LABELS, MATCH_STATUS_LABELS, type MatchEndName, type MatchStatusName } from "@/lib/match-rules";
import { cn } from "@/lib/utils";

const TONE: Record<MatchStatusName, string> = {
  NEW: "bg-secondary text-primary",
  TALKING: "bg-gold/20 text-[#6b5414]",
  FAMILIES_MET: "bg-gold/30 text-[#5c480f]",
  ENGAGED: "bg-primary text-primary-foreground",
  MARRIED: "bg-emerald-50 text-emerald-800",
  NOT_PROCEEDING: "bg-muted text-foreground/70",
};

export function MatchBadge({ status, className }: { status: MatchStatusName; className?: string }) {
  return <span className={cn("inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold", TONE[status], className)}>{MATCH_STATUS_LABELS[status]}</span>;
}

export function EndedLine({ reason }: { reason: MatchEndName | null }) {
  return reason ? <span className="block text-xs font-medium text-[#6b5414]">{MATCH_END_LABELS[reason]}</span> : null;
}
