import { Suspense } from "react";
import type { Metadata } from "next";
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
      <div className="overflow-x-auto rounded-2xl border bg-card">
        <table className="w-full min-w-[52rem] text-left text-sm">
          <thead>
            <tr className="border-b bg-secondary/60">
              <th scope="col" className="px-4 py-3 font-semibold">Email</th>
              <th scope="col" className="px-4 py-3 font-semibold">Role</th>
              <th scope="col" className="px-4 py-3 font-semibold">Added / last login</th>
              <th scope="col" className="px-4 py-3 font-semibold">Actions logged</th>
              <th scope="col" className="px-4 py-3 font-semibold">Change</th>
            </tr>
          </thead>
          <tbody>
            {team.map((t) => (
              <tr key={t.id} className="border-b last:border-0">
                <td className="px-4 py-3 font-medium">{t.email}</td>
                <td className="px-4 py-3">
                  {TEAM_ROLE_LABELS[t.role]}
                  {t.active ? null : <span className="block text-xs font-medium text-destructive">Access removed</span>}
                </td>
                <td className="px-4 py-3 text-foreground/80">
                  {formatDate(t.createdAt)}
                  <span className="block text-xs text-muted-foreground">{t.lastLoginAt ? formatDate(t.lastLoginAt) : "Never logged in"}</span>
                </td>
                <td className="px-4 py-3">{nf.format(t.actions)}</td>
                <td className="px-4 py-3">
                  {t.id === me.id ? <span className="text-muted-foreground">You</span> : <TeamMemberActions id={t.id} email={t.email} role={t.role} active={t.active} />}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <section aria-labelledby="add-title" className="space-y-4">
        <div>
          <h2 id="add-title" className="text-3xl font-semibold">Add someone</h2>
          <p className="text-sm text-muted-foreground">
            Admins moderate, manage members, plans and payments. Super admins can also see and download every member&apos;s full details and manage this team.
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
