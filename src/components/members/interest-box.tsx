"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckIcon, HeartIcon, MessageCircleIcon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { WeddingLink } from "@/components/members/wedding";
import { apiPost } from "@/lib/api-client";
import type { InterestState, ProfileView } from "@/server/services/profile-view.service";

const SENT_STATUS: Record<InterestState["status"], string> = {
  PENDING: "Interest sent. Waiting for a reply.",
  ACCEPTED: "Your interest was accepted.",
  DECLINED: "Your interest was declined.",
  WITHDRAWN: "Interest withdrawn.",
};

/** Accept / decline buttons for an interest the member received (also used on the Interests page). */
export function RespondButtons({ interestId, name }: { interestId: string; name: string }) {
  const router = useRouter();
  const [pending, setPending] = useState<"ACCEPT" | "DECLINE" | null>(null);
  async function respond(decision: "ACCEPT" | "DECLINE") {
    setPending(decision);
    const res = await apiPost<{ status: string }>(`/interests/${interestId}/respond`, { decision });
    setPending(null);
    if (!res.success) {
      toast.error(res.error.message);
      return;
    }
    toast.success(decision === "ACCEPT" ? `You accepted ${name}'s interest.` : `You declined ${name}'s interest.`);
    router.refresh();
  }
  return (
    <div className="grid grid-cols-2 gap-2">
      <Button type="button" disabled={pending !== null} onClick={() => void respond("ACCEPT")} className="h-10 rounded-full">
        <CheckIcon className="size-4" aria-hidden="true" /> {pending === "ACCEPT" ? "…" : "Accept"}
      </Button>
      <Button type="button" variant="outline" disabled={pending !== null} onClick={() => void respond("DECLINE")} className="h-10 rounded-full">
        <XIcon className="size-4" aria-hidden="true" /> {pending === "DECLINE" ? "…" : "Decline"}
      </Button>
    </div>
  );
}

/** "Message": opens the conversation. A free member can open it only once a paid member has written first. */
function MessageButton({ profileCode, name, chat }: { profileCode: string; name: string; chat: ProfileView["chat"] }) {
  if (chat.started || chat.canStart) {
    return (
      <Button asChild className="h-11 w-full rounded-full">
        <Link href={`/account/messages/${profileCode}`}>
          <MessageCircleIcon className="size-4" aria-hidden="true" /> {chat.started ? `Message ${name}` : `Start a conversation`}
        </Link>
      </Button>
    );
  }
  return (
    <div className="space-y-2 rounded-xl bg-secondary/60 p-3 text-sm text-muted-foreground">
      <p>A paid member starts the conversation. When {name} writes to you, you can reply for free.</p>
      <Button asChild variant="outline" className="h-10 w-full rounded-full">
        <Link href="/plans">Upgrade to message first</Link>
      </Button>
    </div>
  );
}

/** Interest panel on a profile: send (paid members), reply (anyone), or show where things stand. */
export function InterestBox({
  profileCode,
  name,
  interest,
  isPaid,
  profileLive,
  chat,
  match,
}: {
  profileCode: string;
  name: string;
  interest: InterestState | null;
  isPaid: boolean;
  profileLive: boolean;
  chat: ProfileView["chat"];
  match: ProfileView["match"];
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send() {
    setPending(true);
    setError(null);
    const res = await apiPost<{ id: string }>("/interests", { profileCode });
    setPending(false);
    if (!res.success) {
      setError(res.error.message);
      return;
    }
    toast.success(`Interest sent to ${name}.`);
    router.refresh();
  }

  let body: React.ReactNode;
  if (interest?.direction === "RECEIVED" && interest.status === "PENDING") {
    body = (
      <div className="space-y-3">
        <p className="text-sm text-foreground/85">{name} has sent you an interest.</p>
        <RespondButtons interestId={interest.id} name={name} />
      </div>
    );
  } else if (interest?.status === "ACCEPTED") {
    body = (
      <div className="space-y-3">
        <p className="text-sm font-medium text-emerald-800">You and {name} are connected. You can now take the next step with your families.</p>
        <MessageButton profileCode={profileCode} name={name} chat={chat} />
        {match ? <WeddingLink match={match} /> : null}
      </div>
    );
  } else if (interest?.direction === "RECEIVED") {
    body = <p className="text-sm text-muted-foreground">You declined {name}&apos;s interest.</p>;
  } else if (interest) {
    body = <p className="text-sm text-muted-foreground">{SENT_STATUS[interest.status]}</p>;
  } else if (!isPaid) {
    body = (
      <div className="space-y-3">
        <p className="text-sm text-muted-foreground">Sending interests is for paid members. You can still reply to interests you receive.</p>
        <Button asChild variant="outline" className="h-11 w-full rounded-full">
          <Link href="/plans">Upgrade to send interest</Link>
        </Button>
      </div>
    );
  } else if (!profileLive) {
    body = (
      <p className="text-sm text-muted-foreground">
        You can send interests once your own profile is live, so {name}&apos;s family can see who you are.{" "}
        <Link href="/account/profile" className="font-semibold text-primary underline underline-offset-2">My profile</Link>
      </p>
    );
  } else {
    body = (
      <Button type="button" onClick={() => void send()} disabled={pending} className="h-11 w-full rounded-full">
        <HeartIcon className="size-4" aria-hidden="true" /> {pending ? "Sending…" : "Send interest"}
      </Button>
    );
  }

  return (
    <section aria-labelledby="interest-title" className="rounded-2xl border bg-card p-5">
      <h2 id="interest-title" className="text-xl font-semibold">Interest</h2>
      <div className="mt-3">{body}</div>
      {error ? <p role="alert" className="mt-2 text-xs font-medium text-destructive">{error}</p> : null}
    </section>
  );
}
