import "server-only";
import { redirect } from "next/navigation";
import { isAdminRole, isSuperAdmin } from "@/lib/roles";
import { getCurrentUser, getPageSession, type AuthUser } from "@/server/auth/session";
import { phoneOk } from "@/server/services/phone.service";

/**
 * For member pages: logged-in USER only (admins go to /admin). Call inside a Suspense boundary.
 * When SMS verification is on, members whose mobile number is not verified yet are sent to verify it first.
 */
export async function requireMemberPage(opts: { allowUnverifiedPhone?: boolean } = {}): Promise<AuthUser> {
  const auth = await getCurrentUser();
  if (!auth) redirect("/login?session=expired");
  if (isAdminRole(auth.role)) redirect("/admin");
  if (!opts.allowUnverifiedPhone && !(await phoneOk(auth.id))) redirect("/account/verify-phone");
  return auth;
}

/** For admin pages: ADMIN or SUPER_ADMIN, with the authenticator step done. Call inside a Suspense boundary. */
export async function requireAdminPage(): Promise<AuthUser> {
  const s = await getPageSession();
  if (!s) redirect("/login?session=expired");
  if (!isAdminRole(s.user.role)) redirect("/account");
  if (s.pending) redirect("/two-factor");
  return s.user;
}

/** For /two-factor: an admin between the password and the code. */
export async function requirePendingAdminPage(): Promise<AuthUser> {
  const s = await getPageSession();
  if (!s) redirect("/login?session=expired");
  if (!s.pending) redirect(isAdminRole(s.user.role) ? "/admin" : "/account");
  return s.user;
}

/** For super admin pages: other admins go to the dashboard. Call inside a Suspense boundary. */
export async function requireSuperAdminPage(): Promise<AuthUser> {
  const auth = await requireAdminPage();
  if (!isSuperAdmin(auth.role)) redirect("/admin");
  return auth;
}
