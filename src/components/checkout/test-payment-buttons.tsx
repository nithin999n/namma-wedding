"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiPost } from "@/lib/api-client";

/** Test gateway: pretend the bank said yes or no. The server verifies it like a real payment. */
export function TestPaymentButtons({ orderId }: { orderId: string }) {
  const router = useRouter();
  const [pending, setPending] = useState<"SUCCESS" | "FAILED" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function finish(outcome: "SUCCESS" | "FAILED") {
    setPending(outcome);
    setError(null);
    const res = await apiPost<{ status: string }>(`/payments/test/${orderId}`, { outcome });
    if (!res.success) {
      setPending(null);
      setError(res.error.message);
      return;
    }
    router.replace(`/checkout/${orderId}`);
    router.refresh();
  }

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Button type="button" disabled={pending !== null} onClick={() => void finish("SUCCESS")} className="h-12 rounded-full bg-emerald-700 text-base text-white hover:bg-emerald-800">
          <CheckIcon className="size-5" aria-hidden="true" /> {pending === "SUCCESS" ? "Processing…" : "Payment succeeds"}
        </Button>
        <Button type="button" variant="outline" disabled={pending !== null} onClick={() => void finish("FAILED")} className="h-12 rounded-full text-base">
          <XIcon className="size-5" aria-hidden="true" /> {pending === "FAILED" ? "Processing…" : "Payment fails"}
        </Button>
      </div>
      {error ? <p role="alert" className="text-sm font-medium text-destructive">{error}</p> : null}
    </div>
  );
}
