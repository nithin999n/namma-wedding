"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { UserPlusIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { apiPost, apiRequest } from "@/lib/api-client";
import { TEAM_ROLE_LABELS, type TeamRole } from "@/lib/roles";
import type { TeamAction } from "@/lib/validation/admin";

const field =
  "h-11 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40 aria-invalid:border-destructive";

/** Create an admin login. The super admin tells the person their password; they can change it with "Forgot password". */
export function AddTeamMember() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<TeamRole>("ADMIN");
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrors({});
    setPending(true);
    const res = await apiPost<{ id: string }>("/admin/team", { email, password, role });
    setPending(false);
    if (!res.success) {
      setErrors(res.error.fields ?? { form: res.error.message });
      return;
    }
    toast.success(`${email.trim()} can now log in as ${role === "SUPER_ADMIN" ? "a super admin" : "an admin"}.`);
    setEmail("");
    setPassword("");
    setRole("ADMIN");
    router.refresh();
  }

  const error = (key: string) =>
    errors[key] ? <p id={`team-${key}-error`} role="alert" className="mt-1 text-xs font-medium text-destructive">{errors[key]}</p> : null;

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4 rounded-2xl border bg-card p-5 sm:p-6">
      <div className="grid gap-4 md:grid-cols-3">
        <div>
          <label htmlFor="team-email" className="mb-1 block text-sm font-medium">Email</label>
          <input id="team-email" type="email" autoComplete="off" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" aria-invalid={errors.email ? true : undefined} aria-describedby={errors.email ? "team-email-error" : undefined} className={field} />
          {error("email")}
        </div>
        <div>
          <label htmlFor="team-password" className="mb-1 block text-sm font-medium">Password (10 or more characters)</label>
          <input id="team-password" type="password" autoComplete="new-password" required value={password} onChange={(e) => setPassword(e.target.value)} aria-invalid={errors.password ? true : undefined} aria-describedby={errors.password ? "team-password-error" : undefined} className={field} />
          {error("password")}
        </div>
        <div>
          <label htmlFor="team-role" className="mb-1 block text-sm font-medium">Role</label>
          <select id="team-role" value={role} onChange={(e) => setRole(e.target.value === "SUPER_ADMIN" ? "SUPER_ADMIN" : "ADMIN")} className={field}>
            <option value="ADMIN">{TEAM_ROLE_LABELS.ADMIN}</option>
            <option value="SUPER_ADMIN">{TEAM_ROLE_LABELS.SUPER_ADMIN}</option>
          </select>
          {error("role")}
        </div>
      </div>
      {error("form")}
      <Button type="submit" disabled={pending || !email.trim() || !password} className="h-11 rounded-full px-6">
        <UserPlusIcon className="size-4" aria-hidden="true" /> {pending ? "Adding…" : "Add to team"}
      </Button>
    </form>
  );
}

const CONFIRM: Record<TeamAction, (email: string) => string | null> = {
  make_super: (e) => `Make ${e} a super admin? They will see and download every member's full details and can add or remove admins, including you.`,
  make_admin: (e) => `Change ${e} to a normal admin?`,
  disable: (e) => `Remove admin access for ${e}? They are logged out straight away.`,
  enable: () => null,
};

/** Role and access buttons for one person on the team (never shown for yourself). */
export function TeamMemberActions({ id, email, role, active }: { id: string; email: string; role: TeamRole; active: boolean }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  async function run(action: TeamAction) {
    const question = CONFIRM[action](email);
    if (question && !window.confirm(question)) return;
    setPending(true);
    const res = await apiRequest(`/admin/team/${id}`, { method: "PATCH", body: { action } });
    setPending(false);
    if (!res.success) {
      toast.error(res.error.message);
      return;
    }
    toast.success(`${email} updated.`);
    router.refresh();
  }

  const roleAction: TeamAction = role === "SUPER_ADMIN" ? "make_admin" : "make_super";
  return (
    <div className="flex flex-wrap gap-2">
      {active ? (
        <>
          <Button type="button" variant="outline" className="rounded-full" disabled={pending} onClick={() => run(roleAction)}>
            {roleAction === "make_super" ? "Make super admin" : "Make normal admin"}
          </Button>
          <Button type="button" variant="destructive" className="rounded-full" disabled={pending} onClick={() => run("disable")}>Remove access</Button>
        </>
      ) : (
        <Button type="button" variant="outline" className="rounded-full" disabled={pending} onClick={() => run("enable")}>Restore access</Button>
      )}
    </div>
  );
}
