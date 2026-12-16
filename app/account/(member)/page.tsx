import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import {
  AlertTriangleIcon,
  ArrowRightIcon,
  BellIcon,
  CheckIcon,
  CircleIcon,
  CrownIcon,
  EyeIcon,
  EyeOffIcon,
  HeartHandshakeIcon,
  HeartIcon,
  LifeBuoyIcon,
  MessageCircleIcon,
  PencilLineIcon,
  SearchIcon,
  SettingsIcon,
  SparklesIcon,
  UserRoundIcon,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { KasutiPattern } from "@/components/brand/kasuti-pattern";
import { Rangoli } from "@/components/brand/rangoli";
import { Reveal, RevealGroup, RevealItem } from "@/components/site/reveal";
import { CompletenessRing } from "@/components/account/completeness-ring";
import { EmptyState, StatusBadge, formatDate } from "@/components/account/bits";
import { LogoutQuickLink } from "@/components/account/logout-quick-link";
import { requireMemberPage } from "@/server/auth/page-guard";
import { getMemberOverview, type MemberOverview } from "@/server/services/profile.service";
import { listMyPhotos, type MyPhoto } from "@/server/services/photo.service";
import { OwnPhoto } from "@/components/account/own-photo";
import { matchesEmptyState } from "@/components/account/member-states";
import { visitorCount } from "@/server/services/visitor.service";
import { unreadCounts } from "@/server/services/notification.service";
import { db } from "@/server/db";

export const metadata: Metadata = { title: "My account" };

const STATUS_LINE: Record<MemberOverview["profile"]["status"], string> = {
  DRAFT: "Complete your profile and publish it. It goes live straight away, so members can find you in search and matches.",
  LIVE: "Your profile is live. Members can now find you in search and recommended matches.",
  HIDDEN: "Your profile is hidden from other members at the moment. Please contact us if you have questions.",
  BLOCKED: "Your profile is blocked. Please contact us if you have questions.",
};

function WelcomeCard({ o, photos }: { o: MemberOverview; photos: MyPhoto[] }) {
  const { profile, completeness } = o;
  const cta =
    profile.status === "DRAFT"
      ? { href: "/account/profile/edit", label: completeness.ready ? "Check and publish" : "Complete my profile" }
      : profile.status === "LIVE"
        ? { href: "/account/profile", label: "View my profile" }
        : { href: "/contact", label: "Contact us" };
  return (
    <Reveal className="relative overflow-hidden rounded-3xl bg-primary text-primary-foreground shadow-[0_30px_80px_-40px_rgba(79,10,26,0.8)]">
      <KasutiPattern className="absolute inset-0 h-full w-full text-gold opacity-[0.12]" />
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,transparent_0%,var(--maroon-deep)_80%)]"
      />
      <Rangoli className="nw-spin-slow absolute -right-24 -bottom-24 size-80 text-gold opacity-20" />
      <div className="relative flex flex-col gap-8 p-6 sm:p-10 md:flex-row md:items-center md:justify-between">
        <div className="max-w-xl space-y-4">
          <p lang="kn" className="font-heading text-lg text-gold-soft">
            ನಮಸ್ಕಾರ
          </p>
          <div className="flex items-center gap-4">
            <OwnPhoto photos={photos} name={o.firstName} tone="light" className="size-20 shrink-0 rounded-2xl sm:size-24" />
            <h1 className="text-4xl leading-tight font-semibold sm:text-5xl">Namaskara, {o.firstName}!</h1>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-semibold tracking-[0.12em] text-gold-soft ring-1 ring-white/15">
              Profile ID · {profile.profileCode}
            </span>
            <StatusBadge status={profile.status} className="ring-white/20" />
          </div>
          <p className="text-sm leading-relaxed text-primary-foreground/80">{STATUS_LINE[profile.status]}</p>
          <Button asChild className="h-11 rounded-full bg-gold px-6 text-accent-foreground hover:bg-gold-soft">
            <Link href={cta.href}>
              {cta.label} <ArrowRightIcon className="size-4" aria-hidden="true" />
            </Link>
          </Button>
        </div>
        <CompletenessRing percent={completeness.percent} size={148} className="self-center" />
      </div>
    </Reveal>
  );
}

function MembershipCard({ o }: { o: MemberOverview }) {
  const m = o.membership;
  return (
    <article className="flex h-full flex-col rounded-2xl border-2 border-gold/60 bg-card p-6">
      <div className="flex items-center gap-3">
        <span className="flex size-11 items-center justify-center rounded-full bg-gold/15 text-primary ring-1 ring-gold/40">
          <CrownIcon className="size-5" aria-hidden="true" />
        </span>
        <div>
          <p className="text-xs font-semibold tracking-[0.16em] text-muted-foreground uppercase">Membership</p>
          <h2 className="text-2xl font-semibold">{m ? m.planName : "Free member"}</h2>
        </div>
      </div>
      {m ? (
        <div className="mt-5 flex-1 space-y-4 text-sm">
          {m.daysLeft <= 7 && !m.next ? (
            <p role="status" className="flex items-start gap-2 rounded-xl bg-gold/15 p-3 text-foreground">
              <AlertTriangleIcon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
              Ends {m.daysLeft <= 1 ? "tomorrow" : `in ${m.daysLeft} days`}. Renew now and lose no days.
            </p>
          ) : null}
          <dl className="grid grid-cols-2 gap-4">
            <div>
              <dt className="text-muted-foreground">Valid until</dt>
              <dd className="mt-0.5 font-semibold">{formatDate(m.endsAt)}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Contact views left</dt>
              <dd className="mt-0.5 font-semibold">
                {Math.max(0, m.contactViewLimit - m.contactViewsUsed)} of {m.contactViewLimit}
              </dd>
            </div>
          </dl>
          <div>
            <div
              role="progressbar"
              aria-label="Contact views used"
              aria-valuemin={0}
              aria-valuemax={m.contactViewLimit}
              aria-valuenow={m.contactViewsUsed}
              className="h-2 overflow-hidden rounded-full bg-muted"
            >
              <div
                className="h-full rounded-full bg-gold"
                style={{ width: `${Math.min(100, (m.contactViewsUsed / Math.max(1, m.contactViewLimit)) * 100)}%` }}
              />
            </div>
            <p className="mt-1.5 text-xs text-muted-foreground">
              {m.contactViewsUsed} used
              {m.unlimitedForAccepted ? " · Members who accept your interest do not count" : ""}
            </p>
          </div>
          {m.next ? (
            <p className="rounded-xl bg-secondary/70 p-3 text-xs">
              <strong>{m.next.planName}</strong> starts {formatDate(m.next.startsAt)} and runs until {formatDate(m.next.endsAt)}.
            </p>
          ) : null}
          <ul className="flex flex-wrap gap-1.5" aria-label="Included in your plan">
            {[
              ["Messages", true],
              ["Who viewed me", true],
              ["Featured in search", m.highlightProfile],
              ["Open contact", m.letMatchesContact],
              ["Private browsing", m.privateBrowsing],
            ]
              .filter(([, on]) => on)
              .map(([label]) => (
                <li key={String(label)} className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-1 text-xs font-medium text-primary">
                  <CheckIcon className="size-3" aria-hidden="true" /> {label}
                </li>
              ))}
          </ul>
        </div>
      ) : (
        <ul className="mt-5 flex-1 space-y-2 text-sm text-foreground/80">
          {["View complete profiles and family details", "See phone numbers and email", "Send interests and start conversations", "See who viewed your profile"].map((t) => (
            <li key={t} className="flex gap-2">
              <CheckIcon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" /> {t}
            </li>
          ))}
        </ul>
      )}
      <Button asChild className="mt-6 h-11 rounded-full">
        <Link href="/plans">{m ? "Renew or upgrade" : "Upgrade"}</Link>
      </Button>
    </article>
  );
}

function ChecklistCard({ o }: { o: MemberOverview }) {
  const editable = o.profile.status !== "BLOCKED";
  return (
    <article className="flex h-full flex-col rounded-2xl border bg-card p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold tracking-[0.16em] text-muted-foreground uppercase">Your profile</p>
          <h2 className="text-2xl font-semibold">{o.completeness.percent}% complete</h2>
        </div>
        <CompletenessRing percent={o.completeness.percent} size={64} tone="dark" compact />
      </div>
      <ul className="mt-5 flex-1 space-y-2.5 text-sm">
        {o.completeness.sections.map((s) => (
          <li key={s.key} className={s.done ? "flex gap-2.5" : "flex gap-2.5 text-muted-foreground"}>
            {s.done ? (
              <CheckIcon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
            ) : (
              <CircleIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground/50" aria-hidden="true" />
            )}
            <span>
              {s.done ? null : <span className="sr-only">To do: </span>}
              {s.label}
            </span>
          </li>
        ))}
      </ul>
      <Button asChild variant="outline" className="mt-6 h-11 rounded-full">
        <Link href={editable ? "/account/profile/edit" : "/account/profile"}>{editable ? "Edit profile" : "View profile"}</Link>
      </Button>
    </article>
  );
}

const QUICK_LINKS = [
  { href: "/account/profile", label: "My profile", text: "See your profile as you entered it", icon: UserRoundIcon },
  { href: "/account/profile/edit", label: "Edit profile", text: "Update details and partner preferences", icon: PencilLineIcon },
  { href: "/account/messages", label: "Messages", text: "Chat with members you are connected to", icon: MessageCircleIcon },
  { href: "/account/visitors", label: "Who viewed me", text: "Members who opened your profile", icon: EyeIcon },
  { href: "/search", label: "Search", text: "Filter by age, religion, city and more", icon: SearchIcon },
  { href: "/account/notifications", label: "Notifications", text: "Interests, messages and reminders", icon: BellIcon },
  { href: "/account/settings", label: "Settings", text: "Emails, privacy, password and your data", icon: SettingsIcon },
  { href: "/plans", label: "Plans", text: "Compare memberships and prices", icon: CrownIcon },
  { href: "/contact", label: "Help & support", text: "Email or call our team", icon: LifeBuoyIcon },
] as const;

function QuickLinks() {
  return (
    <section aria-labelledby="quick-links-title">
      <h2 id="quick-links-title" className="text-2xl font-semibold">
        Quick links
      </h2>
      <RevealGroup className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {QUICK_LINKS.map((l) => (
          <RevealItem key={l.href}>
            <Link
              href={l.href}
              className="group flex h-full flex-col gap-3 rounded-2xl border bg-card p-4 transition-[transform,box-shadow,border-color] duration-300 hover:-translate-y-0.5 hover:border-gold/60 hover:shadow-[0_18px_40px_-28px_rgba(42,26,20,0.45)] sm:p-5"
            >
              <span className="flex size-10 items-center justify-center rounded-full bg-secondary text-primary transition-colors group-hover:bg-gold/20">
                <l.icon className="size-5" aria-hidden="true" />
              </span>
              <span>
                <span className="block font-semibold">{l.label}</span>
                <span className="mt-0.5 block text-xs leading-snug text-muted-foreground">{l.text}</span>
              </span>
            </Link>
          </RevealItem>
        ))}
        <RevealItem>
          <LogoutQuickLink />
        </RevealItem>
      </RevealGroup>
    </section>
  );
}

interface Activity {
  views: number;
  interests: number;
  messages: number;
  notifications: number;
}

async function activityFor(userId: string): Promise<Activity | null> {
  try {
    const [views, interests, counts] = await Promise.all([
      visitorCount(userId),
      db.interest.count({ where: { receiverId: userId, status: "PENDING" } }),
      unreadCounts(userId),
    ]);
    return { views, interests, messages: counts.messages, notifications: counts.notifications };
  } catch {
    return null;
  }
}

function StatTile({ href, icon: Icon, value, label }: { href: string; icon: LucideIcon; value: number; label: string }) {
  return (
    <Link
      href={href}
      className="group flex items-center gap-3 rounded-2xl border bg-card p-4 transition-[transform,box-shadow,border-color] duration-300 hover:-translate-y-0.5 hover:border-gold/60 hover:shadow-[0_18px_40px_-28px_rgba(42,26,20,0.45)]"
    >
      <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-gold/15 text-primary ring-1 ring-gold/40 transition-colors group-hover:bg-gold/25">
        <Icon className="size-5" aria-hidden="true" />
      </span>
      <span className="min-w-0">
        <span className="block font-heading text-3xl leading-none font-semibold lining-nums tabular-nums">{value}</span>
        <span className="mt-1 block text-xs leading-snug text-muted-foreground">{label}</span>
      </span>
    </Link>
  );
}

function ActivityStrip({ a }: { a: Activity }) {
  return (
    <RevealGroup className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <RevealItem>
        <StatTile href="/account/visitors" icon={EyeIcon} value={a.views} label="Profile views (90 days)" />
      </RevealItem>
      <RevealItem>
        <StatTile href="/account/interests" icon={HeartIcon} value={a.interests} label="Interests waiting for you" />
      </RevealItem>
      <RevealItem>
        <StatTile href="/account/messages" icon={MessageCircleIcon} value={a.messages} label="Unread messages" />
      </RevealItem>
      <RevealItem>
        <StatTile href="/account/notifications" icon={BellIcon} value={a.notifications} label="New notifications" />
      </RevealItem>
    </RevealGroup>
  );
}

function PausedBanner() {
  return (
    <p role="status" className="flex items-start gap-3 rounded-2xl border border-gold/50 bg-secondary/60 p-4 text-sm text-foreground/85">
      <EyeOffIcon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
      <span>
        You have hidden your profile, so members cannot find you right now.{" "}
        <Link href="/account/settings#visibility" className="font-semibold text-primary underline underline-offset-2">
          Show my profile again
        </Link>
      </span>
    </p>
  );
}

async function Dashboard() {
  const auth = await requireMemberPage();
  const [o, myPhotos, activity] = await Promise.all([
    getMemberOverview(auth.id),
    listMyPhotos(auth.id).catch(() => null),
    activityFor(auth.id),
  ]);
  if (!o) {
    return (
      <EmptyState
        icon={UserRoundIcon}
        title="We could not find your profile"
        text="Please contact our support team and we will set it up for you."
        action={{ href: "/contact", label: "Contact support" }}
      />
    );
  }
  const matches = matchesEmptyState(o);
  return (
    <div className="space-y-8">
      {o.profile.pausedAt ? <PausedBanner /> : null}
      <WelcomeCard o={o} photos={myPhotos?.photos ?? []} />
      {activity ? <ActivityStrip a={activity} /> : null}
      <RevealGroup className="grid gap-5 md:grid-cols-2">
        <RevealItem>
          <MembershipCard o={o} />
        </RevealItem>
        <RevealItem>
          <ChecklistCard o={o} />
        </RevealItem>
      </RevealGroup>
      <Reveal className="grid gap-5 md:grid-cols-2">
        <EmptyState compact icon={SparklesIcon} {...matches} />
        <EmptyState
          compact
          icon={HeartHandshakeIcon}
          title="Interests"
          text={
            o.membership
              ? "See interests you received and sent. Accept or decline with one tap."
              : "Interests that members send you appear here, ready to accept or decline. Upgrade to send your own."
          }
          action={{ href: "/account/interests", label: "Open interests" }}
        />
      </Reveal>
      <QuickLinks />
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-8" aria-hidden="true">
      <div className="h-72 animate-pulse rounded-3xl bg-primary/80" />
      <div className="grid gap-5 md:grid-cols-2">
        <div className="h-72 animate-pulse rounded-2xl bg-muted" />
        <div className="h-72 animate-pulse rounded-2xl bg-muted" />
      </div>
    </div>
  );
}

export default function AccountPage() {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <Dashboard />
    </Suspense>
  );
}
