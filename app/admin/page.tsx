import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ActivityIcon, BadgeIndianRupeeIcon, CrownIcon, EyeOffIcon, FlagIcon, GemIcon, HandshakeIcon, HeartHandshakeIcon, PartyPopperIcon, SparklesIcon, UserPlusIcon, UsersIcon } from "lucide-react";
import { KasutiPattern } from "@/components/brand/kasuti-pattern";
import { Reveal, RevealGroup, RevealItem } from "@/components/site/reveal";
import { StatusBadge, formatDate } from "@/components/account/bits";
import { ClearRateLimits } from "@/components/admin/clear-rate-limits";
import { AdminPhoto } from "@/components/admin/admin-photo";
import { ACCOUNT_STATUS, Tile, nf } from "@/components/admin/bits";
import { FunnelChart } from "@/components/admin/funnel-chart";
import { SignupsChart } from "@/components/admin/signups-chart";
import { formatRupees } from "@/lib/money";
import { requireAdminPage } from "@/server/auth/page-guard";
import { testPricePaise } from "@/server/providers/payment";
import { matchStats } from "@/server/services/admin-matches.service";
import { getDashboardStats, listRecentMembers, memberFunnel, signupsPerDay } from "@/server/services/admin.service";

export const metadata: Metadata = { title: "Dashboard" };

async function Dashboard() {
  await requireAdminPage();
  const [s, signups, members, funnel, matches] = await Promise.all([getDashboardStats(), signupsPerDay(30), listRecentMembers(8), memberFunnel(), matchStats()]);

  const testPrice = testPricePaise();

  return (
    <>
      {testPrice ? (
        <p role="status" className="rounded-2xl border-2 border-dashed border-destructive/60 bg-destructive/5 p-4 text-sm font-medium">
          Test price is on: every new order charges {formatRupees(testPrice)} instead of the plan price. Remove TEST_PRICE_RUPEES from the
          server .env before real members pay.
        </p>
      ) : null}
      <Reveal className="relative overflow-hidden rounded-3xl bg-primary p-6 text-primary-foreground sm:p-10">
        <KasutiPattern className="absolute inset-0 h-full w-full text-gold opacity-[0.12]" />
        <div className="relative flex flex-wrap items-end justify-between gap-6">
          <div className="space-y-2">
            <p className="text-xs font-semibold tracking-[0.2em] text-gold-soft uppercase">Dashboard</p>
            <h1 className="text-4xl font-semibold sm:text-5xl">Namaskara, team Nammawedding</h1>
            <p className="text-sm text-primary-foreground/80">
              Profiles and photos go live without pre-approval. Spot-check what is new and act quickly on reports.
              {s.openReports > 0 ? ` ${nf.format(s.openReports)} open report${s.openReports === 1 ? "" : "s"}.` : " No open reports."}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href="/admin/moderation#reports" className="inline-flex h-11 items-center rounded-full bg-gold px-6 text-sm font-semibold text-accent-foreground transition-colors hover:bg-gold-soft">
              Reports ({nf.format(s.openReports)})
            </Link>
            <Link href="/admin/moderation#new-profiles" className="inline-flex h-11 items-center rounded-full bg-white/10 px-6 text-sm font-semibold text-primary-foreground ring-1 ring-white/25 transition-colors hover:bg-white/20">
              New profiles ({nf.format(s.newProfiles7d)})
            </Link>
            <Link href="/admin/users" className="inline-flex h-11 items-center rounded-full bg-white/10 px-6 text-sm font-semibold text-primary-foreground ring-1 ring-white/25 transition-colors hover:bg-white/20">
              Find a member
            </Link>
          </div>
        </div>
      </Reveal>

      <section aria-labelledby="stats-title">
        <h2 id="stats-title" className="sr-only">Key numbers</h2>
        <RevealGroup as="div" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {(
            [
              ["Total members", nf.format(s.totalMembers), UsersIcon, false],
              ["Active members (30 days)", nf.format(s.activeMembers30d), ActivityIcon, false],
              ["Paid members", nf.format(s.paidMembers), CrownIcon, false],
              ["Revenue (real payments)", formatRupees(s.revenuePaise), BadgeIndianRupeeIcon, false],
              ["Open reports", nf.format(s.openReports), FlagIcon, s.openReports > 0],
              ["New sign-ups (7 days)", nf.format(s.newSignups7d), UserPlusIcon, false],
              ["New profiles (7 days)", nf.format(s.newProfiles7d), SparklesIcon, false],
              ["Hidden profiles", nf.format(s.hiddenProfiles), EyeOffIcon, false],
            ] as const
          ).map(([label, value, icon, hl]) => (
            <RevealItem key={label}>
              <dl>
                <Tile label={label} value={value} icon={icon} highlight={hl} />
              </dl>
            </RevealItem>
          ))}
        </RevealGroup>
        <p className="mt-3 text-xs text-muted-foreground">
          Active: logged in during the last 30 days. Revenue leaves out test payments (mock gateway, PayU or Paytm test mode).
        </p>
      </section>

      <section aria-labelledby="matches-title" className="space-y-4">
        <div className="flex items-end justify-between gap-3">
          <h2 id="matches-title" className="text-3xl font-semibold">Matches</h2>
          <Link href="/admin/matches" className="text-sm font-semibold text-primary hover:underline">All matches</Link>
        </div>
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {(
            [
              ["This week", matches.week, HeartHandshakeIcon, "/admin/matches"],
              ["Total", matches.total, HandshakeIcon, "/admin/matches"],
              ["Engaged", matches.engaged, GemIcon, "/admin/matches?status=ENGAGED"],
              ["Married", matches.married, PartyPopperIcon, "/admin/matches?status=MARRIED"],
            ] as const
          ).map(([label, value, icon, href]) => (
            <Link key={label} href={href} className="rounded-2xl transition-shadow hover:shadow-md focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none">
              <dl>
                <Tile label={label} value={nf.format(value)} icon={icon} />
              </dl>
            </Link>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <SignupsChart data={signups} />
        <FunnelChart steps={funnel} />
      </div>

      <div className="grid grid-cols-1 gap-8 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <section aria-labelledby="members-title" className="space-y-4">
          <div className="flex items-end justify-between gap-3">
            <h2 id="members-title" className="text-3xl font-semibold">Newest members</h2>
            <Link href="/admin/users" className="text-sm font-semibold text-primary hover:underline">All members</Link>
          </div>
          <div className="overflow-x-auto rounded-2xl border bg-card">
            <table className="w-full min-w-[36rem] text-left text-sm">
              <thead>
                <tr className="border-b bg-secondary/60">
                  <th scope="col" className="px-4 py-3 font-semibold">Member</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Profile</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Account</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Joined</th>
                </tr>
              </thead>
              <tbody>
                {members.map((m) => (
                  <tr key={m.id} className="border-b last:border-0">
                    <td className="px-4 py-3">
                      <Link href={`/admin/users/${m.id}`} className="flex items-center gap-3 hover:underline">
                        <AdminPhoto id={m.photoId} alt={m.name ? `Photo of ${m.name}` : "Member photo"} className="size-10 rounded-full" sizes="40px" />
                        <span className="min-w-0">
                          <span className="block font-medium">{m.name ?? "—"}</span>
                          <span className="block text-xs text-muted-foreground">{m.email}</span>
                        </span>
                      </Link>
                    </td>
                    <td className="px-4 py-3">
                      {m.profileStatus ? <StatusBadge status={m.profileStatus} /> : "—"}
                      {m.profileCode ? <span className="mt-1 block text-xs text-muted-foreground">{m.profileCode}</span> : null}
                    </td>
                    <td className="px-4 py-3 text-foreground/80">{ACCOUNT_STATUS[m.status] ?? m.status}</td>
                    <td className="px-4 py-3 text-foreground/80">{formatDate(m.createdAt)}</td>
                  </tr>
                ))}
                {members.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-10 text-center text-muted-foreground">No members yet.</td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </section>
        <section aria-labelledby="support-title" className="space-y-4">
          <h2 id="support-title" className="text-3xl font-semibold">Member support</h2>
          <ClearRateLimits />
        </section>
      </div>
    </>
  );
}

function Skeleton() {
  return (
    <div className="space-y-8" aria-hidden="true">
      <div className="h-48 animate-pulse rounded-3xl bg-primary/80" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-28 animate-pulse rounded-2xl bg-muted" />
        ))}
      </div>
    </div>
  );
}

export default function AdminDashboardPage() {
  return (
    <Suspense fallback={<Skeleton />}>
      <Dashboard />
    </Suspense>
  );
}
