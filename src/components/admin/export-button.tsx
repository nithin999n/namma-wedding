"use client";

import { DownloadIcon } from "lucide-react";
import { toast } from "sonner";
import { useStepUp } from "@/components/admin/step-up";
import { FRESH_CODE_HEADER } from "@/lib/admin-rules";
import { ErrorCode, type ApiResponse } from "@/lib/api-types";
import { cn } from "@/lib/utils";

/** Downloads a CSV after a fresh authenticator code (super admins only; the server checks both and logs it). */
export function ExportButton({ path, label, what, className }: { path: string; label: string; what: string; className?: string }) {
  const stepUp = useStepUp();

  async function download(code: string): Promise<ApiResponse<true>> {
    const failed = (message: string): ApiResponse<true> => ({ success: false, data: null, error: { code: ErrorCode.INTERNAL_ERROR, message } });
    try {
      const res = await fetch(`/api/v1${path}`, { headers: { [FRESH_CODE_HEADER]: code }, credentials: "same-origin", cache: "no-store" });
      if (!res.ok) return (await res.json()) as ApiResponse<true>;
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? "nammawedding.csv";
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      return { success: true, data: true, error: null };
    } catch {
      return failed("The download failed. Please check your connection and try again.");
    }
  }

  async function onClick() {
    const res = await stepUp({ title: `Download ${what}`, text: "The file holds personal data. The download is recorded in the action log.", confirmLabel: "Download" }, download);
    if (res && !res.success) toast.error(res.error.message);
    else if (res) toast.success("Downloaded.");
  }

  return (
    <button type="button" onClick={() => void onClick()} className={cn("inline-flex h-11 items-center gap-2 rounded-full border bg-card px-6 text-sm font-semibold text-primary transition-colors hover:border-gold/60", className)}>
      <DownloadIcon className="size-4" aria-hidden="true" /> {label}
    </button>
  );
}
