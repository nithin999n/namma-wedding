"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { UserPlusIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useStepUp } from "@/components/admin/step-up";
import { apiRequest } from "@/lib/api-client";
import { TEAM_ROLE_LABELS, type TeamRole } from "@/lib/roles";
import type { TeamAction } from "@/lib/validation/admin";

const field =
  "h-11 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40 aria-invalid:border-destructive";

/** Create an admin login. The super admin tells the person their password; they can change it with "Forgot password". */
export function AddTeamMember() {
  const router = useRouter();
  const stepUp = useStepUp();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<TeamRole>("ADMIN");
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrors({});
    setPending(true);
    const res = await stepUp({ title: `Add ${email.trim()}`, text: `They will be ${role === "SUPER_ADMIN" ? "a super admin" : "an admin"} and can see members' private details.`, confirmLabel: "Add to team" }, (code) =>
      apiRequest<{ id: string }>("/admin/team", { method: "POST", body: { email, password, role }, code }),
    );
    setPending(false);
    if (!res) return;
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

const ASK: Record<TeamAction | "remove", (email: string) => { title: string; text: string; confirmLabel: string; destructive?: boolean }> = {
  make_super: (e) => ({ title: "Make super admin", text: `${e} can then do everything, including plans, downloads, and adding or removing admins (also you).`, confirmLabel: "Make super admin" }),
  make_admin: (e) => ({ title: "Make normal admin", text: `${e} can then no longer manage admins or plans, or download data.`, confirmLabel: "Make normal admin" }),
  disable: (e) => ({ title: "Disable this login", text: `${e} is logged out straight away and cannot log in until you enable them again.`, confirmLabel: "Disable", destructive: true }),
  enable: (e) => ({ title: "Enable this login", text: `${e} can log in again.`, confirmLabel: "Enable" }),
  reset_2fa: (e) => ({ title: "Reset authenticator", text: `For a lost phone. ${e} is logged out and scans a new QR code at the next login. First make sure it is really them asking.`, confirmLabel: "Reset", destructive: true }),
  remove: (e) => ({ title: "Remove from the team", text: `${e} can never log in again. What they did stays in the action log.`, confirmLabel: "Remove", destructive: true }),
};

/** Role and access buttons for one person on the team (never shown for yourself). Each asks for a fresh code. */
export function TeamMemberActions({ id, email, role, active, twoFactor }: { id: string; email: string; role: TeamRole; active: boolean; twoFactor: boolean }) {
  const router = useRouter();
  const stepUp = useStepUp();

  async function run(action: TeamAction | "remove") {
    const res = await stepUp(ASK[action](email), (code) =>
      action === "remove" ? apiRequest(`/admin/team/${id}`, { method: "DELETE", code }) : apiRequest(`/admin/team/${id}`, { method: "PATCH", body: { action }, code }),
    );
    if (!res) return;
    if (!res.success) return void toast.error(res.error.message);
    toast.success(action === "remove" ? `${email} was removed.` : `${email} updated.`);
    router.refresh();
  }

  const roleAction: TeamAction = role === "SUPER_ADMIN" ? "make_admin" : "make_super";
  const cls = "h-10 rounded-full px-4";
  return (
    <div className="flex flex-wrap gap-2">
      {active ? (
        <>
          <Button type="button" variant="outline" className={cls} onClick={() => void run(roleAction)}>{roleAction === "make_super" ? "Make super admin" : "Make normal admin"}</Button>
          {twoFactor ? <Button type="button" variant="outline" className={cls} onClick={() => void run("reset_2fa")}>Reset authenticator</Button> : null}
          <Button type="button" variant="destructive" className={cls} onClick={() => void run("disable")}>Disable</Button>
        </>
      ) : (
        <Button type="button" variant="outline" className={cls} onClick={() => void run("enable")}>Enable</Button>
      )}
      <Button type="button" variant="destructive" className={cls} onClick={() => void run("remove")}>Remove</Button>
    </div>
  );
}
