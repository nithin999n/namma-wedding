import Link from "next/link";
import { SendIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Opens the last step of profile setup, where the member checks their details, gives consent and
 * publishes the profile (DRAFT → LIVE, straight away: there is no pre-approval).
 */
export function PublishButton({ className, variant = "default" }: { className?: string; variant?: "default" | "gold" }) {
  return (
    <Button
      asChild
      className={cn(
        "h-11 rounded-full px-6",
        variant === "gold" && "bg-gold text-accent-foreground hover:bg-gold-soft",
        className,
      )}
    >
      <Link href="/account/setup?step=review">
        <SendIcon className="size-4" aria-hidden="true" />
        Check and publish
      </Link>
    </Button>
  );
}
