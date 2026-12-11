import "server-only";
import { redirect } from "next/navigation";
import { getCurrentUser, type AuthUser } from "@/server/auth/session";

/** For member pages: logged-in USER only (admins go to /admin). Call inside a Suspense boundary. */
export async function requireMemberPage(): Promise<AuthUser> {
  const auth = await getCurrentUser();
  if (!auth) redirect("/login?session=expired");
  if (auth.role === "ADMIN") redirect("/admin");
  return auth;
}

/** For admin pages: ADMIN only. Call inside a Suspense boundary. */
export async function requireAdminPage(): Promise<AuthUser> {
  const auth = await getCurrentUser();
  if (!auth) redirect("/login?session=expired");
  if (auth.role !== "ADMIN") redirect("/account");
  return auth;
}
