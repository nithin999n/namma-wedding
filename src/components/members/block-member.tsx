"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { BanIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/messages/modal";
import { apiPost } from "@/lib/api-client";

/**
 * "Block": asks once, then neither member sees the other in search, matches or profiles, and no messages can be
 * sent either way. Undo from Account settings → Blocked members. `after` is where to go next.
 */
export function BlockMember({ profileCode, name, after = "/search" }: { profileCode: string; name: string; after?: string }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);

  async function block() {
    setPending(true);
    const res = await apiPost<{ blocked: boolean }>("/blocks", { profileCode });
    setPending(false);
    if (!res.success) {
      toast.error(res.error.message);
      return;
    }
    toast.success(`${name} is blocked. You can unblock them in Account settings.`);
    router.replace(after);
    router.refresh();
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setConfirming(true)}
        className="inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-sm text-muted-foreground transition-colors hover:text-destructive focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        <BanIcon className="size-4" aria-hidden="true" /> Block
      </button>
      {confirming ? (
        <Modal labelledBy={`block-${profileCode}`} onClose={() => setConfirming(false)}>
          <h2 id={`block-${profileCode}`} className="text-2xl font-semibold">Block {name}?</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            You will no longer see each other in search, matches or profiles, and neither of you can send messages.
            {" "}{name} is not told. You can unblock them later in Account settings.
          </p>
          <div className="mt-5 flex gap-2">
            <Button type="button" variant="destructive" disabled={pending} onClick={() => void block()} className="h-11 flex-1 rounded-full">
              {pending ? "Blocking…" : `Block ${name}`}
            </Button>
            <Button type="button" variant="outline" disabled={pending} onClick={() => setConfirming(false)} className="h-11 flex-1 rounded-full">
              Cancel
            </Button>
          </div>
        </Modal>
      ) : null}
    </>
  );
}
