"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { SendIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { apiPost } from "@/lib/api-client";
import { cn } from "@/lib/utils";

/** Sends a complete profile to the team for review (DRAFT / REJECTED → PENDING_REVIEW). */
export function SubmitReviewButton({ className, variant = "default" }: { className?: string; variant?: "default" | "gold" }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  return (
    <Button
      type="button"
      disabled={pending}
      className={cn(
        "h-11 rounded-full px-6",
        variant === "gold" && "bg-gold text-accent-foreground hover:bg-gold-soft",
        className,
      )}
      onClick={async () => {
        setPending(true);
        const res = await apiPost("/me/profile/submit");
        setPending(false);
        if (!res.success) {
          toast.error(res.error.message);
          return;
        }
        toast.success("Sent for review. We will let you know as soon as your profile is approved.");
        router.push("/account");
        router.refresh();
      }}
    >
      <SendIcon className="size-4" aria-hidden="true" />
      {pending ? "Sending…" : "Submit for review"}
    </Button>
  );
}
