import "server-only";
import { redirect } from "next/navigation";
import { getCurrentUser, type AuthUser } from "@/server/auth/session";
import { phoneOk } from "@/server/services/phone.service";

/**
 * For member pages: logged-in USER only (admins go to /admin). Call inside a Suspense boundary.
 * When SMS verification is on, members whose mobile number is not verified yet are sent to verify it first.
 */
export async function requireMemberPage(opts: { allowUnverifiedPhone?: boolean } = {}): Promise<AuthUser> {
  const auth = await getCurrentUser();
  if (!auth) redirect("/login?session=expired");
  if (auth.role === "ADMIN") redirect("/admin");
  if (!opts.allowUnverifiedPhone && !(await phoneOk(auth.id))) redirect("/account/verify-phone");
  return auth;
}

/** For admin pages: ADMIN only. Call inside a Suspense boundary. */
export async function requireAdminPage(): Promise<AuthUser> {
  const auth = await getCurrentUser();
  if (!auth) redirect("/login?session=expired");
  if (auth.role !== "ADMIN") redirect("/account");
  return auth;
}
