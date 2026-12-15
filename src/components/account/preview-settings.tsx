"use client";

import { useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { GlobeIcon } from "lucide-react";
import { apiRequest } from "@/lib/api-client";
import type { PreviewSettings as Settings } from "@/lib/validation/showcase";

/**
 * "Public preview" settings on My profile: whether visitors (not logged in) may see a preview of the profile on
 * the home page and /browse, and whether the main photo is shown clearly there. Both off by default; saved at once.
 */
export function PreviewSettings({ initial, profileLive, photosPaidOnly }: { initial: Settings; profileLive: boolean; photosPaidOnly: boolean }) {
  const [s, setS] = useState<Settings>(initial);
  const [saving, setSaving] = useState(false);

  async function save(next: Settings) {
    const before = s;
    setS(next);
    setSaving(true);
    const res = await apiRequest<Settings>("/me/profile/preview", { method: "PATCH", body: next });
    setSaving(false);
    if (!res.success) {
      setS(before);
      toast.error(res.error.message);
      return;
    }
    toast.success(next.showInPreview ? "Saved. Visitors can see your preview." : "Saved. Your profile is not shown to visitors.");
  }

  const box = "mt-0.5 size-5 shrink-0 cursor-pointer accent-[var(--primary)] disabled:cursor-not-allowed";
  return (
    <section aria-labelledby="preview-title" className="rounded-2xl border bg-card p-6 sm:p-8">
      <div className="flex items-start gap-3">
        <GlobeIcon className="mt-1 size-5 shrink-0 text-primary" aria-hidden="true" />
        <div>
          <h2 id="preview-title" className="text-2xl font-semibold">Public preview</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Optional. Visitors who are not logged in can see a short preview on our home page and{" "}
            <Link href="/browse" className="text-primary underline underline-offset-2">Browse profiles</Link>. They never see
            your last name, birth date, family, income or contact details.
          </p>
        </div>
      </div>
      <div className="mt-5 space-y-3">
        <label className="flex cursor-pointer gap-3 rounded-xl p-2 text-sm leading-relaxed hover:bg-muted/60">
          <input
            type="checkbox"
            className={box}
            checked={s.showInPreview}
            disabled={saving}
            onChange={(e) => save({ showInPreview: e.target.checked, showPhotoToVisitors: e.target.checked ? s.showPhotoToVisitors : false })}
          />
          <span>
            Show a preview of my profile to visitors to help me find matches faster (first name, age, city, religion,
            occupation).
          </span>
        </label>
        <label className={`flex gap-3 rounded-xl p-2 pl-10 text-sm leading-relaxed ${s.showInPreview ? "cursor-pointer hover:bg-muted/60" : "opacity-60"}`}>
          <input
            type="checkbox"
            className={box}
            checked={s.showInPreview && s.showPhotoToVisitors}
            disabled={saving || !s.showInPreview}
            onChange={(e) => save({ ...s, showPhotoToVisitors: e.target.checked })}
          />
          <span>
            Show my photo clearly to visitors. Otherwise it stays blurred until they register.
            {photosPaidOnly ? (
              <span className="mt-1 block text-xs text-muted-foreground">
                Your photos are set to paid members only, so visitors always see them blurred.
              </span>
            ) : null}
          </span>
        </label>
        {s.showInPreview && !profileLive ? (
          <p className="px-2 text-xs text-muted-foreground">The preview appears once your profile is live.</p>
        ) : null}
      </div>
    </section>
  );
}
