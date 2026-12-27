import "server-only";
import { redirect } from "next/navigation";
import { isAdminRole, isSuperAdmin } from "@/lib/roles";
import { getCurrentUser, type AuthUser } from "@/server/auth/session";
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

/** For admin pages: ADMIN or SUPER_ADMIN. Call inside a Suspense boundary. */
export async function requireAdminPage(): Promise<AuthUser> {
  const auth = await getCurrentUser();
  if (!auth) redirect("/login?session=expired");
  if (!isAdminRole(auth.role)) redirect("/account");
  return auth;
}

/** For super admin pages: other admins go to the dashboard. Call inside a Suspense boundary. */
export async function requireSuperAdminPage(): Promise<AuthUser> {
  const auth = await requireAdminPage();
  if (!isSuperAdmin(auth.role)) redirect("/admin");
  return auth;
}
