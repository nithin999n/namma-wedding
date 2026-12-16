"use client";

import { useState } from "react";
import Link from "next/link";
import { LockIcon, MailIcon, PhoneIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { apiPost } from "@/lib/api-client";
import type { ContactDetails, ContactState } from "@/server/services/profile-view.service";

function Revealed({ c }: { c: ContactDetails }) {
  const tel = c.phone ? `tel:${c.phone.replace(/[^\d+]/g, "")}` : null;
  return (
    <dl className="space-y-3 text-sm">
      <div className="flex items-center gap-3">
        <PhoneIcon className="size-4 shrink-0 text-primary" aria-hidden="true" />
        <dt className="sr-only">Phone</dt>
        <dd>{tel ? <a href={tel} className="font-semibold text-primary hover:underline">{c.phone}</a> : <span className="text-muted-foreground">Phone number not added</span>}</dd>
      </div>
      <div className="flex items-center gap-3">
        <MailIcon className="size-4 shrink-0 text-primary" aria-hidden="true" />
        <dt className="sr-only">Email</dt>
        <dd className="min-w-0 break-all">
          <a href={`mailto:${c.email}`} className="font-semibold text-primary hover:underline">{c.email}</a>
        </dd>
      </div>
    </dl>
  );
}

/** Contact details: locked for free members, "View contact" for paid members (uses one view unless free). */
export function ContactBox({ profileCode, name, initial }: { profileCode: string; name: string; initial: ContactState }) {
  const [state, setState] = useState<ContactState>(initial);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function reveal() {
    setPending(true);
    setError(null);
    const res = await apiPost<{ contact: ContactDetails; charged: boolean; viewsLeft: number }>(`/profiles/${profileCode}/contact`);
    setPending(false);
    if (!res.success) {
      if (res.error.code === "CONTACT_LIMIT_REACHED") setState({ state: "LIMIT_REACHED" });
      setError(res.error.message);
      return;
    }
    setState({ state: "REVEALED", contact: res.data.contact });
    toast.success(res.data.charged ? `Contact details unlocked. ${res.data.viewsLeft} contact views left.` : "Contact details unlocked.");
  }

  return (
    <section aria-labelledby="contact-title" className="rounded-2xl border-2 border-gold/60 bg-card p-5">
      <h2 id="contact-title" className="text-xl font-semibold">Contact details</h2>
      <div className="mt-3">
        {state.state === "REVEALED" ? (
          <Revealed c={state.contact} />
        ) : state.state === "LOCKED" ? (
          <div className="space-y-3">
            <p className="flex items-start gap-2 text-sm text-muted-foreground">
              <LockIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              Phone number and email are shown to paid members.
            </p>
            <Button asChild className="h-11 w-full rounded-full">
              <Link href="/plans">Upgrade to view</Link>
            </Button>
          </div>
        ) : state.state === "LIMIT_REACHED" ? (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">You have used all the contact views in your plan.</p>
            <Button asChild variant="outline" className="h-11 w-full rounded-full">
              <Link href="/plans">See plans</Link>
            </Button>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              {state.why === "OPEN_CONTACT"
                ? `${name}'s plan lets members contact them directly, so viewing these details is free.`
                : state.free
                  ? `You and ${name} are connected, so viewing these details is free on your plan.`
                  : `Viewing ${name}'s phone and email uses 1 of your ${state.viewsLeft} remaining contact views. Seeing them again later is free.`}
            </p>
            <Button type="button" onClick={() => void reveal()} disabled={pending} className="h-11 w-full rounded-full">
              {pending ? "Unlocking…" : "View contact"}
            </Button>
          </div>
        )}
        {error ? <p role="alert" className="mt-2 text-xs font-medium text-destructive">{error}</p> : null}
      </div>
    </section>
  );
}
