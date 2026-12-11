import Link from "next/link";
import { InfoIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/server/auth/session";
import { getPurchaseEligibility, type PurchaseBlock } from "@/server/services/membership.service";

const ACTIONS: Partial<Record<PurchaseBlock, { href: string; label: string }>> = {
  NOT_LOGGED_IN: { href: "/register", label: "Register free" },
  PROFILE_INCOMPLETE: { href: "/account", label: "Complete my profile" },
  PROFILE_IN_REVIEW: { href: "/account", label: "View my account" },
  PROFILE_REJECTED: { href: "/account", label: "Update my profile" },
};

function Notice({ message, reason }: { message: string; reason: PurchaseBlock }) {
  const action = ACTIONS[reason];
  return (
    <div
      role="status"
      className="mx-auto flex max-w-3xl flex-col gap-4 rounded-2xl border border-gold/50 bg-secondary/60 p-5 sm:flex-row sm:items-center sm:justify-between"
    >
      <p className="flex gap-3 text-sm leading-relaxed text-foreground/85">
        <InfoIcon className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
        <span>
          <strong className="font-semibold text-foreground">Plans are available once your profile is approved.</strong>{" "}
          {message}
        </span>
      </p>
      {action ? (
        <Button asChild className="h-10 shrink-0 self-start rounded-full px-5 sm:self-auto">
          <Link href={action.href}>{action.label}</Link>
        </Button>
      ) : null}
    </div>
  );
}

/**
 * Explains why the visitor cannot buy yet (only approved profiles can). Renders nothing
 * for members who can buy. Reads the session, so wrap it in <Suspense>.
 * The same rule is enforced on the server by `assertCanPurchase`.
 */
export async function PurchaseNotice() {
  const eligibility = await getPurchaseEligibility(await getCurrentUser());
  if (eligibility.canPurchase) return null;
  return <Notice message={eligibility.message} reason={eligibility.reason} />;
}

/** Suspense fallback: most visitors are logged out, so reserve the logged-out notice's space (no layout shift). */
export function PurchaseNoticeFallback() {
  return (
    <div aria-hidden="true" className="invisible">
      <Notice
        reason="NOT_LOGGED_IN"
        message="Register free and create your profile. Once our team approves it, you can choose any plan."
      />
    </div>
  );
}
