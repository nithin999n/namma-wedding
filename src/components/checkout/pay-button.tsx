"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LockIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiPost } from "@/lib/api-client";

/** Creates the order on the server, then goes wherever the gateway says to pay. */
export function PayButton({ planCode, label }: { planCode: string; label: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function pay() {
    setPending(true);
    setError(null);
    const res = await apiPost<{ orderId: string; checkoutUrl: string }>("/orders", { planCode });
    if (!res.success) {
      setPending(false);
      setError(res.error.message);
      return;
    }
    const url = res.data.checkoutUrl;
    if (url.startsWith("/")) router.push(url);
    else window.location.assign(url); // a real gateway's hosted page
  }

  return (
    <div className="space-y-2">
      <Button type="button" onClick={() => void pay()} disabled={pending} className="h-12 w-full rounded-full text-base">
        <LockIcon className="size-4" aria-hidden="true" /> {pending ? "Starting secure payment…" : label}
      </Button>
      {error ? <p role="alert" className="text-sm font-medium text-destructive">{error}</p> : null}
    </div>
  );
}
