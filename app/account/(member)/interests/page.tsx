import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { HeartHandshakeIcon, MessageCircleIcon } from "lucide-react";
import { AccountPageHeading } from "@/components/account/section-page";
import { EmptyState, formatDate } from "@/components/account/bits";
import { ProfileCard, ProfileGrid, ProfileGridSkeleton } from "@/components/members/profile-card";
import { RespondButtons } from "@/components/members/interest-box";
import { WeddingLink } from "@/components/members/wedding";
import { NoProfile } from "@/components/members/browse-bits";
import { requireMemberPage } from "@/server/auth/page-guard";
import { AppError } from "@/server/http";
import { getActiveSubscription } from "@/server/services/membership.service";
import { listInterests, type InterestItem } from "@/server/services/interest.service";

export const metadata: Metadata = { title: "Interests" };

const BADGE: Record<InterestItem["status"], { label: string; className: string }> = {
  PENDING: { label: "Waiting for reply", className: "bg-gold/20 text-[#6b5414]" },
  ACCEPTED: { label: "Accepted", className: "bg-emerald-50 text-emerald-800" },
  DECLINED: { label: "Declined", className: "bg-muted text-foreground/70" },
  WITHDRAWN: { label: "Withdrawn", className: "bg-muted text-foreground/70" },
};

function Status({ i }: { i: InterestItem }) {
  const b = BADGE[i.status];
  return (
    <p className="flex items-center justify-between gap-2 text-xs">
      <span className={`rounded-full px-2 py-0.5 font-semibold ${b.className}`}>{b.label}</span>
      <span className="text-muted-foreground">{formatDate(i.createdAt)}</span>
    </p>
  );
}

function List({ items, received }: { items: InterestItem[]; received: boolean }) {
  const visible = items.filter((i) => i.other);
  return (
    <div className="space-y-4">
      {/* Accepted, but the other profile is hidden now (often because they are getting married): the match stays. */}
      {items.map((i) =>
        i.match && !i.other ? (
          <div key={i.id} className="flex flex-col gap-3 rounded-2xl border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm">
              <span className="font-semibold">{i.match.otherName}</span> <span className="text-muted-foreground">· accepted · their profile is hidden at the moment</span>
            </p>
            <div className="sm:w-72"><WeddingLink match={i.match} /></div>
          </div>
        ) : null,
      )}
    <ProfileGrid>
      {visible.map((i) =>
        i.other ? (
          <ProfileCard
            key={i.id}
            p={i.other}
            footer={
              <div className="space-y-2">
                <Status i={i} />
                {received && i.status === "PENDING" ? <RespondButtons interestId={i.id} name={i.other.firstName} /> : null}
                {i.status === "ACCEPTED" ? (
                  <Link
                    href={`/account/messages/${i.other.profileCode}`}
                    className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-full bg-primary text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
                  >
                    <MessageCircleIcon className="size-4" aria-hidden="true" /> Message
                  </Link>
                ) : null}
                {i.match ? <WeddingLink match={i.match} /> : null}
              </div>
            }
          />
        ) : null,
      )}
    </ProfileGrid>
    </div>
  );
}

async function Interests() {
  const auth = await requireMemberPage();
  const lists = await listInterests(auth.id).catch((e: unknown) => {
    if (e instanceof AppError) return null;
    throw e;
  });
  if (!lists) return <NoProfile />;
  const sub = await getActiveSubscription(auth.id);
  const pending = lists.received.filter((i) => i.status === "PENDING" && i.other).length;

  return (
    <div className="space-y-10">
      <section aria-labelledby="received-title" className="space-y-4">
        <h2 id="received-title" className="text-3xl font-semibold">
          Received{pending ? <span className="ml-2 rounded-full bg-primary px-2.5 py-0.5 align-middle text-sm text-primary-foreground">{pending} new</span> : null}
        </h2>
        {lists.received.some((i) => i.other || i.match) ? (
          <List items={lists.received} received />
        ) : (
          <EmptyState
            compact
            icon={HeartHandshakeIcon}
            title="No interests received yet"
            text="When members send you an interest, it appears here, ready to accept or decline. A complete profile gets more interests."
            action={{ href: "/account/profile/edit", label: "Improve my profile" }}
          />
        )}
      </section>

      <section aria-labelledby="sent-title" className="space-y-4">
        <h2 id="sent-title" className="text-3xl font-semibold">Sent</h2>
        {lists.sent.some((i) => i.other || i.match) ? (
          <List items={lists.sent} received={false} />
        ) : sub ? (
          <EmptyState
            compact
            icon={HeartHandshakeIcon}
            title="You have not sent any interests"
            text="Open a profile you like and tap “Send interest”."
            action={{ href: "/matches", label: "See my matches" }}
          />
        ) : (
          <EmptyState
            compact
            icon={HeartHandshakeIcon}
            title="Send interests with a paid plan"
            text="Free members can receive and reply to interests. Upgrade to send interests to the profiles you like."
            action={{ href: "/plans", label: "See membership plans" }}
          />
        )}
      </section>
    </div>
  );
}

export default function InterestsPage() {
  return (
    <>
      <AccountPageHeading
        eyebrow="Interests"
        title="Interests"
        intro="Interests you receive from members, and the ones you send. Accepting an interest lets both families take the next step."
      />
      <Suspense fallback={<ProfileGridSkeleton />}>
        <Interests />
      </Suspense>
    </>
  );
}
