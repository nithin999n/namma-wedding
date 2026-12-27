"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ReasonDialog } from "@/components/admin/reason-dialog";
import { Button } from "@/components/ui/button";
import { apiPost } from "@/lib/api-client";
import { MATCH_STATUS_LABELS, MATCH_STATUSES, type MatchStatusName } from "@/lib/match-rules";

const field = "h-11 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40";

/** Sets where the match has got to. Every change stays in the history with who and when. */
export function MatchStatusForm({ matchId, status }: { matchId: string; status: MatchStatusName }) {
  const id = useId();
  const router = useRouter();
  const [value, setValue] = useState<MatchStatusName>(status);
  const [note, setNote] = useState("");
  const [pending, setPending] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    const res = await apiPost(`/admin/matches/${matchId}/status`, { status: value, note: note.trim() || undefined });
    setPending(false);
    if (!res.success) return void toast.error(res.error.message);
    toast.success(`Status: ${MATCH_STATUS_LABELS[value]}`);
    setNote("");
    router.refresh();
  }

  return (
    <form onSubmit={save} className="grid gap-3 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)_auto] sm:items-end">
      <div>
        <label htmlFor={`${id}-status`} className="mb-1 block text-sm font-medium">Status</label>
        <select id={`${id}-status`} value={value} onChange={(e) => setValue(e.target.value as MatchStatusName)} className={field}>
          {MATCH_STATUSES.map((s) => (
            <option key={s} value={s}>{MATCH_STATUS_LABELS[s]}</option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor={`${id}-note`} className="mb-1 block text-sm font-medium">Comment for the history (optional)</label>
        <input id={`${id}-note`} value={note} maxLength={250} onChange={(e) => setNote(e.target.value)} className={field} />
      </div>
      <Button type="submit" disabled={pending || value === status} className="h-11 rounded-full px-6">{pending ? "Saving…" : "Save status"}</Button>
    </form>
  );
}

/** Publish or refuse the couple's story. Publishing is possible only while both members agree. */
export function StoryReview({ matchId, canApprove, published }: { matchId: string; canApprove: boolean; published: boolean }) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [pending, setPending] = useState(false);

  async function approve() {
    setPending(true);
    const res = await apiPost(`/admin/matches/${matchId}/story`, { action: "APPROVE" });
    setPending(false);
    if (!res.success) return void toast.error(res.error.message);
    toast.success("Published on the home page.");
    router.refresh();
  }

  return (
    <div className="flex flex-wrap gap-2">
      {published ? null : (
        <Button type="button" disabled={!canApprove || pending} onClick={() => void approve()} className="h-11 rounded-full px-6">{pending ? "Publishing…" : "Approve and publish"}</Button>
      )}
      <Button type="button" variant="outline" disabled={pending} onClick={() => setAsking(true)} className="h-11 rounded-full px-6">{published ? "Take off the website" : "Refuse"}</Button>
      {asking ? (
        <ReasonDialog
          title={published ? "Take this story off the website?" : "Refuse this story?"}
          text="The couple sees your reason and can change the story."
          label="Reason"
          confirmLabel={published ? "Take off" : "Refuse"}
          destructive
          onClose={() => setAsking(false)}
          onSubmit={async (reason) => {
            const res = await apiPost(`/admin/matches/${matchId}/story`, { action: "REJECT", reason });
            if (!res.success) return res.error.fields?.reason ?? res.error.message;
            toast.success("Done. The couple was told.");
            router.refresh();
            return null;
          }}
        />
      ) : null}
    </div>
  );
}
