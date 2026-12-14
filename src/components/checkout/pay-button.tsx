"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { LockIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiPost } from "@/lib/api-client";

interface StartedOrder {
  orderId: string;
  checkoutUrl: string;
  /** Hosted checkouts like PayU need a signed form POST rather than a link. */
  form: { action: string; fields: Record<string, string> } | null;
}

/** Sends the browser to the gateway with a form POST (fields are signed on the server). */
function submitForm({ action, fields }: NonNullable<StartedOrder["form"]>) {
  const form = document.createElement("form");
  form.method = "POST";
  form.action = action;
  form.style.display = "none";
  for (const [name, value] of Object.entries(fields)) {
    const input = document.createElement("input");
    input.type = "hidden";
    input.name = name;
    input.value = value;
    form.appendChild(input);
  }
  document.body.appendChild(form);
  form.submit();
}

/** Creates the order on the server, then goes wherever the gateway says to pay. */
export function PayButton({ planCode, label }: { planCode: string; label: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Coming Back from the gateway can restore this page from the back-forward cache mid-"pending".
  useEffect(() => {
    const reset = (e: PageTransitionEvent) => {
      if (e.persisted) setPending(false);
    };
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);

  async function pay() {
    setPending(true);
    setError(null);
    const res = await apiPost<StartedOrder>("/orders", { planCode });
    if (!res.success) {
      setPending(false);
      setError(res.error.message);
      return;
    }
    if (res.data.form) {
      submitForm(res.data.form);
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
