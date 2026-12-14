import { Suspense } from "react";
import type { Metadata } from "next";
import {
  BadgeIndianRupeeIcon,
  CheckCheckIcon,
  CrownIcon,
  FlagIcon,
  ImageIcon,
  ShieldCheckIcon,
  UserPlusIcon,
  UsersIcon,
  type LucideIcon,
} from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { KasutiPattern } from "@/components/brand/kasuti-pattern";
import { MotionProvider } from "@/components/motion-provider";
import { Reveal, RevealGroup, RevealItem } from "@/components/site/reveal";
import { LogoutTextButton } from "@/components/account/nav";
import { StatusBadge, formatDate } from "@/components/account/bits";
import { ReviewActions } from "@/components/admin/review-actions";
import { ClearRateLimits } from "@/components/admin/clear-rate-limits";
import { AdminPhoto } from "@/components/admin/admin-photo";
import { listPendingPhotos, type PendingPhoto } from "@/server/services/photo.service";
import { MembershipsTable, PaymentsTable } from "@/components/admin/payment-tables";
import { listActiveMembershipsForAdmin, listPaymentsForAdmin } from "@/server/services/payment.service";
import { PROFILE_CREATED_FOR_LABELS } from "@/lib/validation/auth";
import { formatRupees } from "@/lib/money";
import { requireAdminPage } from "@/server/auth/page-guard";
import {
  getDashboardStats,
  listPendingProfiles,
  listPlansForAdmin,
  listRecentMembers,
  type PendingProfile,
} from "@/server/services/admin.service";
import { formatDuration } from "@/server/services/plan.service";

export const metadata: Metadata = { title: "Admin", robots: { index: false, follow: false } };

const nf = new Intl.NumberFormat("en-IN");

const ACCOUNT_STATUS: Record<string, string> = {
  PENDING_VERIFICATION: "Email not verified",
  ACTIVE: "Active",
  BLOCKED: "Blocked",
  DELETED: "Deleted",
};

function Tile({ label, value, icon: Icon, highlight = false }: { label: string; value: string; icon: LucideIcon; highlight?: boolean }) {
  return (
    <div className={highlight ? "rounded-2xl border-2 border-gold/60 bg-card p-5" : "rounded-2xl border bg-card p-5"}>
      <div className="flex items-center justify-between gap-3">
        <dt className="text-sm text-muted-foreground">{label}</dt>
        <span className="flex size-9 items-center justify-center rounded-full bg-secondary text-primary">
          <Icon className="size-4" aria-hidden="true" />
        </span>
      </div>
      <dd className="mt-2 font-heading text-4xl leading-none font-semibold text-foreground">{value}</dd>
    </div>
  );
}

function QueueCard({ p }: { p: PendingProfile }) {
  const place = [p.city, p.state].filter(Boolean).join(", ");
  return (
    <article className="flex flex-col gap-5 rounded-2xl border bg-card p-5 sm:p-6 lg:flex-row lg:items-start lg:justify-between">
      <div className="flex min-w-0 gap-4">
        <AdminPhoto id={p.photoId} alt={`Main photo of ${p.fullName}`} className="aspect-[4/5] w-20 rounded-xl sm:w-24" />
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-2xl font-semibold">{p.fullName}</h3>
            <span className="rounded-full bg-secondary px-2.5 py-0.5 text-xs font-semibold text-primary">{p.profileCode}</span>
          </div>
          <p className="text-sm text-foreground/80">
            {p.gender === "FEMALE" ? "Bride" : "Groom"}, {p.age} · {p.motherTongue}
            {p.religion ? ` · ${p.religion}` : ""}
            {place ? ` · ${place}` : ""}
          </p>
          <p className="text-sm text-foreground/80">
            {[p.highestEducation, p.occupation].filter(Boolean).join(" · ") || "Education and occupation not given"}
          </p>
          {p.aboutMe ? <p className="line-clamp-3 max-w-2xl text-sm leading-relaxed text-muted-foreground">“{p.aboutMe}”</p> : null}
          <p className="text-xs text-muted-foreground">
            Created by: {PROFILE_CREATED_FOR_LABELS[p.createdFor as keyof typeof PROFILE_CREATED_FOR_LABELS] ?? p.createdFor} ·{" "}
            {p.email} · Submitted {p.submittedAt ? formatDate(p.submittedAt) : "—"}
          </p>
        </div>
      </div>
      <div className="shrink-0 lg:w-80">
        <ReviewActions
          endpoint={`/admin/profiles/${p.id}/review`}
          id={p.id}
          approvedMessage={`${p.fullName}'s profile is approved and now live.`}
          rejectedMessage={`${p.fullName}'s profile was sent back with your note.`}
        />
      </div>
    </article>
  );
}

function PhotoQueueCard({ p }: { p: PendingPhoto }) {
  return (
    <article className="flex flex-col overflow-hidden rounded-2xl border bg-card">
      <AdminPhoto id={p.id} size="lg" alt={`New photo from ${p.fullName}`} className="aspect-[4/5] w-full" sizes="(min-width: 1280px) 300px, (min-width: 640px) 45vw, 100vw" />
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-lg font-semibold">{p.fullName}</h3>
            <span className="rounded-full bg-secondary px-2 py-0.5 text-[0.7rem] font-semibold text-primary">{p.profileCode}</span>
          </div>
          <p className="text-xs text-muted-foreground">
            {p.gender === "FEMALE" ? "Bride" : "Groom"} · {p.email}
          </p>
          <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              Profile <StatusBadge status={p.profileStatus} />
            </span>
            {p.isPrimary ? <span className="font-semibold text-primary">Main photo</span> : null}
            <span>Added {formatDate(p.createdAt)}</span>
          </p>
        </div>
        <div className="mt-auto">
          <ReviewActions
            endpoint={`/admin/photos/${p.id}/review`}
            id={p.id}
            approvedMessage={`Photo approved. Members can now see it on ${p.fullName}'s profile.`}
            rejectedMessage="Photo rejected. The member was emailed your reason."
            placeholder="e.g. Your face is not clearly visible. Please add a recent photo of just you."
          />
        </div>
      </div>
    </article>
  );
}

async function AdminDashboard() {
  const auth = await requireAdminPage();
  const [s, queue, photoQueue, members, plans, payments, memberships] = await Promise.all([
    getDashboardStats(),
    listPendingProfiles(20),
    listPendingPhotos(30),
    listRecentMembers(8),
    listPlansForAdmin(),
    listPaymentsForAdmin(50),
    listActiveMembershipsForAdmin(100),
  ]);

  return (
    <>
      <header className="sticky top-0 z-40 border-b bg-background/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <Logo variant="responsive" height={38} href="/admin" eager />
            <span className="rounded-full bg-primary px-3 py-1 text-xs font-semibold tracking-[0.14em] text-primary-foreground uppercase">
              Admin
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="hidden text-sm text-muted-foreground md:inline">{auth.email}</span>
            <LogoutTextButton />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl space-y-10 px-4 py-8 sm:px-6 md:py-10">
        <Reveal className="relative overflow-hidden rounded-3xl bg-primary p-6 text-primary-foreground sm:p-10">
          <KasutiPattern className="absolute inset-0 h-full w-full text-gold opacity-[0.12]" />
          <div className="relative flex flex-wrap items-end justify-between gap-6">
            <div className="space-y-2">
              <p className="text-xs font-semibold tracking-[0.2em] text-gold-soft uppercase">Dashboard</p>
              <h1 className="text-4xl font-semibold sm:text-5xl">Namaskara, team Nammawedding</h1>
              <p className="text-sm text-primary-foreground/80">
                {s.pendingProfiles > 0
                  ? `${nf.format(s.pendingProfiles)} profile${s.pendingProfiles === 1 ? " is" : "s are"} waiting for review.`
                  : "No profiles are waiting for review."}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <a
                href="#review"
                className="inline-flex h-11 items-center rounded-full bg-gold px-6 text-sm font-semibold text-accent-foreground transition-colors hover:bg-gold-soft"
              >
                Go to review queue
              </a>
              <a
                href="#photos"
                className="inline-flex h-11 items-center rounded-full bg-white/10 px-6 text-sm font-semibold text-primary-foreground ring-1 ring-white/25 transition-colors hover:bg-white/20"
              >
                Photos ({nf.format(s.pendingPhotos)})
              </a>
            </div>
          </div>
        </Reveal>

        <section aria-labelledby="stats-title">
          <h2 id="stats-title" className="sr-only">Key numbers</h2>
          <RevealGroup as="div" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {(
              [
                ["Total members", nf.format(s.totalMembers), UsersIcon, false],
                ["New sign-ups (7 days)", nf.format(s.newSignups7d), UserPlusIcon, false],
                ["Profiles awaiting review", nf.format(s.pendingProfiles), ShieldCheckIcon, s.pendingProfiles > 0],
                ["Photos awaiting review", nf.format(s.pendingPhotos), ImageIcon, s.pendingPhotos > 0],
                ["Open reports", nf.format(s.openReports), FlagIcon, s.openReports > 0],
                ["Paid members", nf.format(s.paidMembers), CrownIcon, false],
                ["Revenue (all time)", formatRupees(s.revenuePaise), BadgeIndianRupeeIcon, false],
              ] as const
            ).map(([label, value, icon, hl]) => (
              <RevealItem key={label}>
                <dl>
                  <Tile label={label} value={value} icon={icon} highlight={hl} />
                </dl>
              </RevealItem>
            ))}
          </RevealGroup>
        </section>

        <section id="review" aria-labelledby="review-title" className="scroll-mt-24 space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 id="review-title" className="text-3xl font-semibold">Profile review queue</h2>
              <p className="text-sm text-muted-foreground">Oldest first. Approved profiles go live in search immediately.</p>
            </div>
            <span className="rounded-full bg-secondary px-3 py-1 text-sm font-semibold text-primary">{nf.format(s.pendingProfiles)} waiting</span>
          </div>
          {queue.length ? (
            <div className="space-y-4">
              {queue.map((p) => (
                <QueueCard key={p.id} p={p} />
              ))}
            </div>
          ) : (
            <div className="flex flex-col items-center rounded-2xl border bg-card px-6 py-14 text-center">
              <span className="flex size-14 items-center justify-center rounded-full bg-gold/15 text-primary ring-1 ring-gold/40">
                <CheckCheckIcon className="size-6" aria-hidden="true" />
              </span>
              <h3 className="mt-4 text-2xl font-semibold">All caught up</h3>
              <p className="mt-1 text-sm text-muted-foreground">New profiles appear here as soon as members submit them.</p>
            </div>
          )}
        </section>

        <section id="photos" aria-labelledby="photos-title" className="scroll-mt-24 space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 id="photos-title" className="text-3xl font-semibold">Photo review queue</h2>
              <p className="text-sm text-muted-foreground">
                Oldest first. Members only see someone&apos;s photo after you approve it. Rejected photos stay hidden and the member is emailed your reason.
              </p>
            </div>
            <span className="rounded-full bg-secondary px-3 py-1 text-sm font-semibold text-primary">{nf.format(s.pendingPhotos)} waiting</span>
          </div>
          {photoQueue.length ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {photoQueue.map((p) => (
                <PhotoQueueCard key={p.id} p={p} />
              ))}
            </div>
          ) : (
            <div className="flex flex-col items-center rounded-2xl border bg-card px-6 py-10 text-center">
              <span className="flex size-12 items-center justify-center rounded-full bg-gold/15 text-primary ring-1 ring-gold/40">
                <ImageIcon className="size-5" aria-hidden="true" />
              </span>
              <h3 className="mt-3 text-xl font-semibold">No photos waiting</h3>
              <p className="mt-1 text-sm text-muted-foreground">New photos appear here as soon as members add them.</p>
            </div>
          )}
        </section>

        <div className="grid grid-cols-1 gap-8 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <section aria-labelledby="members-title" className="space-y-4">
            <h2 id="members-title" className="text-3xl font-semibold">Newest members</h2>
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
                        <div className="flex items-center gap-3">
                          <AdminPhoto id={m.photoId} alt={m.name ? `Photo of ${m.name}` : "Member photo"} className="size-10 rounded-full" sizes="40px" />
                          <div className="min-w-0">
                            <span className="block font-medium">{m.name ?? "—"}</span>
                            <span className="block text-xs text-muted-foreground">{m.email}</span>
                          </div>
                        </div>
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

          <div className="space-y-8">
            <section aria-labelledby="plans-title" className="space-y-4">
              <h2 id="plans-title" className="text-3xl font-semibold">Membership plans</h2>
              <ul className="divide-y rounded-2xl border bg-card">
                {plans.map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-4 px-4 py-3 text-sm">
                    <div>
                      <span className="font-semibold">{p.name}</span>
                      {p.badge ? <span className="ml-2 rounded-full bg-gold/20 px-2 py-0.5 text-xs font-semibold">{p.badge}</span> : null}
                      {!p.isActive ? <span className="ml-2 text-xs text-muted-foreground">(hidden)</span> : null}
                      <span className="block text-xs text-muted-foreground">
                        {formatDuration(p.durationDays)} · {p.contactViewLimit} contacts · {nf.format(p.activeMembers)} active
                      </span>
                    </div>
                    <span className="font-heading text-xl font-semibold">{formatRupees(p.pricePaise)}</span>
                  </li>
                ))}
              </ul>
            </section>

            <section aria-labelledby="support-title" className="space-y-4">
              <h2 id="support-title" className="text-3xl font-semibold">Member support</h2>
              <ClearRateLimits />
            </section>
          </div>
        </div>

        <section id="payments" aria-labelledby="payments-title" className="scroll-mt-24 space-y-4">
          <div>
            <h2 id="payments-title" className="text-3xl font-semibold">Payments</h2>
            <p className="text-sm text-muted-foreground">Latest 50 orders with a payment attempt, newest first.</p>
          </div>
          <PaymentsTable rows={payments} />
        </section>

        <section id="memberships" aria-labelledby="memberships-title" className="scroll-mt-24 space-y-4">
          <div>
            <h2 id="memberships-title" className="text-3xl font-semibold">Active memberships</h2>
            <p className="text-sm text-muted-foreground">Running now or starting later (renewals), ending soonest first.</p>
          </div>
          <MembershipsTable rows={memberships} />
        </section>
      </main>
    </>
  );
}

function AdminSkeleton() {
  return (
    <div className="mx-auto w-full max-w-7xl space-y-8 px-4 py-10 sm:px-6" aria-hidden="true">
      <div className="h-48 animate-pulse rounded-3xl bg-primary/80" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-28 animate-pulse rounded-2xl bg-muted" />
        ))}
      </div>
    </div>
  );
}

export default function AdminPage() {
  return (
    <MotionProvider>
      <div className="min-h-dvh bg-background">
        <Suspense fallback={<AdminSkeleton />}>
          <AdminDashboard />
        </Suspense>
      </div>
    </MotionProvider>
  );
}
