import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { EyeIcon, LockIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AccountPageHeading } from "@/components/account/section-page";
import { EmptyState } from "@/components/account/bits";
import { ProfileCard, ProfileGrid, ProfileGridSkeleton } from "@/components/members/profile-card";
import { NoProfile } from "@/components/members/browse-bits";
import { KasutiPattern } from "@/components/brand/kasuti-pattern";
import { requireMemberPage } from "@/server/auth/page-guard";
import { AppError } from "@/server/http";
import { listVisitors, VISITORS_WINDOW_DAYS } from "@/server/services/visitor.service";
import { timeAgo } from "@/lib/time";

export const metadata: Metadata = { title: "Who viewed my profile" };

/** Free members: the number only, over blurred placeholder cards (no real data on the page), and an upgrade button. */
function UpgradePrompt({ count }: { count: number }) {
  return (
    <div className="relative overflow-hidden rounded-3xl border-2 border-gold/60 bg-card">
      <div aria-hidden="true" className="grid grid-cols-2 gap-3 p-4 blur-[6px] select-none sm:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="aspect-[4/5] rounded-2xl bg-[linear-gradient(160deg,var(--primary),var(--maroon-deep))]">
            <KasutiPattern className="h-full w-full text-gold opacity-20" />
          </div>
        ))}
      </div>
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-background/70 p-6 text-center backdrop-blur-[1px]">
        <span className="flex size-14 items-center justify-center rounded-full bg-gold/20 text-primary ring-1 ring-gold/50">
          <LockIcon className="size-6" aria-hidden="true" />
        </span>
        <p className="font-heading text-5xl font-semibold text-primary">{count}</p>
        <p className="max-w-sm text-sm text-foreground/85">
          {count === 1 ? "member viewed" : "members viewed"} your profile in the last {VISITORS_WINDOW_DAYS} days. Upgrade to see who they
          are and send them an interest.
        </p>
        <Button asChild className="h-11 rounded-full px-6">
          <Link href="/plans">Upgrade to see who</Link>
        </Button>
      </div>
    </div>
  );
}

async function Visitors() {
  const auth = await requireMemberPage();
  const v = await listVisitors(auth.id).catch((e: unknown) => {
    if (e instanceof AppError) return null;
    throw e;
  });
  if (!v) return <NoProfile />;
  if (v.count === 0) {
    return (
      <EmptyState
        icon={EyeIcon}
        title="No profile views yet"
        text="When members open your profile, you will see it here. Profiles with photos and a complete About me get many more views."
        action={{ href: "/account/profile", label: "Improve my profile" }}
      />
    );
  }
  if (!v.items) return <UpgradePrompt count={v.count} />;
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        {v.count} member{v.count === 1 ? "" : "s"} viewed your profile in the last {VISITORS_WINDOW_DAYS} days.
      </p>
      <ProfileGrid>
        {v.items.map((i) => (
          <ProfileCard
            key={i.card.profileCode}
            p={i.card}
            footer={
              <p className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                <span>Viewed {timeAgo(i.lastViewedAt)}</span>
                {i.visits > 1 ? <span className="rounded-full bg-secondary px-2 py-0.5 font-semibold text-primary">{i.visits}×</span> : null}
              </p>
            }
          />
        ))}
      </ProfileGrid>
    </div>
  );
}

export default function VisitorsPage() {
  return (
    <>
      <AccountPageHeading
        eyebrow="Profile views"
        title="Who viewed my profile"
        intro="Members who opened your profile recently. Members on a plan with private browsing are never shown."
      />
      <Suspense fallback={<ProfileGridSkeleton />}>
        <Visitors />
      </Suspense>
    </>
  );
}
