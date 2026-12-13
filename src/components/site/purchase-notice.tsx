import Link from "next/link";
import { InfoIcon, LightbulbIcon, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/server/auth/session";
import { getPurchaseEligibility, type PurchaseBlock } from "@/server/services/membership.service";

const ACTIONS: Partial<Record<PurchaseBlock, { href: string; label: string }>> = {
  NOT_LOGGED_IN: { href: "/register", label: "Register free" },
  EMAIL_NOT_VERIFIED: { href: "/verify-email", label: "Verify my email" },
};

function Notice({
  icon: Icon,
  message,
  action,
}: {
  icon: LucideIcon;
  message: string;
  action?: { href: string; label: string };
}) {
  return (
    <div
      role="status"
      className="mx-auto flex max-w-3xl flex-col gap-4 rounded-2xl border border-gold/50 bg-secondary/60 p-5 sm:flex-row sm:items-center sm:justify-between"
    >
      <p className="flex gap-3 text-sm leading-relaxed text-foreground/85">
        <Icon className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
        <span>{message}</span>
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
 * Above the plans: tells visitors what they need before buying (an account with a verified email),
 * and gives members whose profile is not yet submitted a gentle tip that never blocks buying.
 * Renders nothing for members who can buy and have a complete profile. Reads the session, so wrap
 * it in <Suspense>. The same rule is enforced on the server by `assertCanPurchase`.
 */
export async function PurchaseNotice() {
  const eligibility = await getPurchaseEligibility(await getCurrentUser());
  if (!eligibility.canPurchase) {
    return <Notice icon={InfoIcon} message={eligibility.message} action={ACTIONS[eligibility.reason]} />;
  }
  if (eligibility.profileIncomplete) {
    return (
      <Notice
        icon={LightbulbIcon}
        message="Tip: Complete your profile so others can find you. You can choose a plan now or later."
        action={{ href: "/account/setup", label: "Complete my profile" }}
      />
    );
  }
  return null;
}

/** Suspense fallback: most visitors are logged out, so reserve the logged-out notice's space (no layout shift). */
export function PurchaseNoticeFallback() {
  return (
    <div aria-hidden="true" className="invisible">
      <Notice
        icon={InfoIcon}
        message="Register free and verify your email, then choose any plan."
        action={{ href: "/register", label: "Register free" }}
      />
    </div>
  );
}
