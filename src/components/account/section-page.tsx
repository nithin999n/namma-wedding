import type { LucideIcon } from "lucide-react";
import { Suspense } from "react";
import { EmptyState } from "@/components/account/bits";
import type { EmptyCopy } from "@/components/account/member-states";
import { requireMemberPage } from "@/server/auth/page-guard";
import { getMemberOverview, type MemberOverview } from "@/server/services/profile.service";

/** Page heading used across the member area. */
export function AccountPageHeading({ eyebrow, title, intro }: { eyebrow: string; title: string; intro?: string }) {
  return (
    <div className="mb-8 space-y-2">
      <p className="nw-eyebrow">{eyebrow}</p>
      <h1 className="text-4xl font-semibold sm:text-5xl">{title}</h1>
      {intro ? <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">{intro}</p> : null}
    </div>
  );
}

async function StateBody({ icon, copy }: { icon: LucideIcon; copy: (o: MemberOverview) => EmptyCopy }) {
  const auth = await requireMemberPage();
  const o = await getMemberOverview(auth.id);
  const c: EmptyCopy = o
    ? copy(o)
    : { title: "We could not find your profile", text: "Please contact our support team.", action: { href: "/contact", label: "Contact support" } };
  return <EmptyState icon={icon} {...c} />;
}

/** A member-area section whose content depends on the member's profile status. */
export function StatePage(props: { icon: LucideIcon; copy: (o: MemberOverview) => EmptyCopy }) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-muted" aria-hidden="true" />}>
      <StateBody {...props} />
    </Suspense>
  );
}
