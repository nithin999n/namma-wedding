import Link from "next/link";
import { EyeOffIcon, SearchXIcon } from "lucide-react";
import { EmptyState } from "@/components/account/bits";
import type { Viewer } from "@/server/services/search.service";

/** Shown while the member's own profile is not live: they can browse, but nobody can find them yet. */
export function NotVisibleBanner({ status, paused = false }: { status: Viewer["profileStatus"]; paused?: boolean }) {
  if (status === "LIVE" && paused) {
    return (
      <p role="status" className="mb-6 flex items-start gap-3 rounded-2xl border border-gold/50 bg-secondary/60 p-4 text-sm text-foreground/85">
        <EyeOffIcon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
        <span>
          You have hidden your profile, so other members cannot find you right now.{" "}
          <Link href="/account/settings#visibility" className="font-semibold text-primary underline underline-offset-2">
            Show my profile again
          </Link>
        </span>
      </p>
    );
  }
  if (status === "LIVE") return null;
  const hidden = status === "HIDDEN" || status === "BLOCKED";
  const text = hidden
    ? "Your profile is hidden from other members at the moment. Please contact us if you have questions."
    : "Your profile is not visible to other members yet. Complete and publish it so they can find you.";
  return (
    <p role="status" className="mb-6 flex items-start gap-3 rounded-2xl border border-gold/50 bg-secondary/60 p-4 text-sm text-foreground/85">
      <EyeOffIcon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
      <span>
        {text}{" "}
        {hidden ? (
          <Link href="/contact" className="font-semibold text-primary underline underline-offset-2">
            Contact us
          </Link>
        ) : (
          <Link href="/account/setup" className="font-semibold text-primary underline underline-offset-2">
            Complete my profile
          </Link>
        )}
      </span>
    </p>
  );
}

export function NoResults({ text, action }: { text: string; action?: { href: string; label: string } }) {
  return <EmptyState icon={SearchXIcon} title="No profiles found" text={text} action={action} />;
}

export function NoProfile() {
  return (
    <EmptyState
      icon={SearchXIcon}
      title="We could not find your profile"
      text="You need a matrimony profile to browse members. Please contact our support team."
      action={{ href: "/contact", label: "Contact support" }}
    />
  );
}
