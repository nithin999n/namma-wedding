"use client";

import { useState } from "react";
import { CopyIcon, DownloadIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

/** The ten backup codes, the only time they are shown. Continue unlocks once the admin says they are saved. */
export function BackupCodes({ codes, onDone, doneLabel }: { codes: string[]; onDone: () => void; doneLabel: string }) {
  const [saved, setSaved] = useState(false);
  const text = `Nammawedding admin backup codes\nEach code works once.\n\n${codes.join("\n")}\n`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Copied.");
    } catch {
      toast.error("Could not copy. Please write the codes down.");
    }
  }
  function download() {
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "nammawedding-backup-codes.txt";
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  return (
    <div className="space-y-5">
      <p className="text-sm text-foreground/80">
        Use one of these if you lose your phone. Each works once. <strong>They are shown only now</strong>, so save them somewhere safe, not on the same phone.
      </p>
      <ul className="grid grid-cols-2 gap-2 rounded-2xl border bg-card p-4 text-center font-mono text-sm font-semibold tracking-wide sm:text-base" aria-label="Backup codes">
        {codes.map((c) => (
          <li key={c} className="py-1">{c}</li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" className="h-11 rounded-full px-5" onClick={() => void copy()}>
          <CopyIcon className="size-4" aria-hidden="true" /> Copy
        </Button>
        <Button type="button" variant="outline" className="h-11 rounded-full px-5" onClick={download}>
          <DownloadIcon className="size-4" aria-hidden="true" /> Download
        </Button>
      </div>
      <label className="flex items-start gap-3 text-sm">
        <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} className="mt-0.5 size-5 accent-[var(--primary)]" />
        I have saved these codes
      </label>
      <Button type="button" size="lg" className="h-11 w-full text-base" disabled={!saved} onClick={onDone}>{doneLabel}</Button>
    </div>
  );
}
