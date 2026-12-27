import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { formatDate } from "@/components/account/bits";
import { AddTeamMember, TeamMemberActions } from "@/components/admin/team-manager";
import { nf } from "@/components/admin/bits";
import { TEAM_ROLE_LABELS } from "@/lib/roles";
import { requireSuperAdminPage } from "@/server/auth/page-guard";
import { listTeam } from "@/server/services/admin-team.service";

export const metadata: Metadata = { title: "Team" };

async function Team() {
  const me = await requireSuperAdminPage();
  const team = await listTeam();
  return (
    <>
      <ul className="divide-y rounded-2xl border bg-card">
        {team.map((t) => (
          <li key={t.id} className="flex flex-col gap-4 p-4 sm:p-5 lg:flex-row lg:items-center lg:justify-between">
            <div className="min-w-0 space-y-1.5">
              <p className="font-semibold break-all">{t.email}{t.id === me.id ? <span className="ml-2 text-sm font-normal text-muted-foreground">(you)</span> : null}</p>
              <p className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                <span className="rounded-full bg-secondary px-2.5 py-1 text-primary">{TEAM_ROLE_LABELS[t.role]}</span>
                <span className={t.twoFactor ? "rounded-full bg-emerald-50 px-2.5 py-1 text-emerald-800" : "rounded-full bg-gold/20 px-2.5 py-1 text-[#6b5414]"}>{t.twoFactor ? "Authenticator on" : "Authenticator not set up yet"}</span>
                {t.active ? null : <span className="rounded-full bg-red-50 px-2.5 py-1 text-red-800">Disabled</span>}
              </p>
              <p className="text-xs text-muted-foreground">
                Added {formatDate(t.createdAt)} · {t.lastLoginAt ? `last login ${formatDate(t.lastLoginAt)}` : "never logged in"} · {nf.format(t.actions)} action{t.actions === 1 ? "" : "s"} logged
              </p>
            </div>
            {t.id === me.id ? (
              <Link href="/admin/security" className="text-sm font-semibold text-primary hover:underline">My security</Link>
            ) : (
              <TeamMemberActions id={t.id} email={t.email} role={t.role} active={t.active} twoFactor={t.twoFactor} />
            )}
          </li>
        ))}
      </ul>
      <section aria-labelledby="add-title" className="space-y-4">
        <div>
          <h2 id="add-title" className="text-3xl font-semibold">Add someone</h2>
          <p className="text-sm text-muted-foreground">
            Admins moderate, look after members and see payments. Super admins can also manage this team, edit plans and download data. Everyone sets up an authenticator app at their first login.
          </p>
        </div>
        <AddTeamMember />
      </section>
    </>
  );
}

export default function AdminTeamPage() {
  return (
    <>
      <div>
        <h1 className="text-4xl font-semibold">Team</h1>
        <p className="mt-1 text-sm text-muted-foreground">Everyone who can log in to this admin portal. Only super admins see this page.</p>
      </div>
      <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-muted" aria-hidden="true" />}>
        <Team />
      </Suspense>
    </>
  );
}
