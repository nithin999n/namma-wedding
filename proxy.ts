import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySession } from "@/server/auth/jwt";
import { homePathFor } from "@/lib/form";
import { isAdminRole } from "@/lib/roles";

/**
 * Optimistic route guard (signature check only, no DB). The real checks —
 * account status, token revocation, roles — happen in pages and API handlers.
 */
const PROTECTED = ["/two-factor", "/account", "/admin", "/matches", "/search", "/profile", "/checkout"];
/** Member-only pages: admins have no matrimony profile, so they are sent to /admin. */
const MEMBER_ONLY = ["/account", "/matches", "/search", "/profile", "/checkout"];
const GUEST_ONLY = ["/login", "/register", "/verify-email", "/forgot-password"];

const matches = (path: string, list: string[]) => list.some((p) => path === p || path.startsWith(`${p}/`));

export async function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const session = await verifySession(req.cookies.get(SESSION_COOKIE)?.value);

  if (matches(pathname, PROTECTED)) {
    if (!session) {
      const url = new URL("/login", req.url);
      url.searchParams.set("next", `${pathname}${search}`);
      return NextResponse.redirect(url);
    }
    // Admins have no matrimony profile, so /account is never their page (and vice versa).
    if (matches(pathname, ["/admin", "/two-factor"]) && !isAdminRole(session.role)) {
      return NextResponse.redirect(new URL("/account", req.url));
    }
    if (matches(pathname, MEMBER_ONLY) && isAdminRole(session.role)) {
      return NextResponse.redirect(new URL("/admin", req.url));
    }
  }

  // The public preview is for visitors. Logged-in members follow the member rules (search, full profile, photo
  // privacy), so they are sent there with the same choices. Admins may look at the public pages.
  if (matches(pathname, ["/browse"]) && session && !isAdminRole(session.role)) {
    const code = pathname.split("/")[2];
    const url = new URL(code ? `/profile/${code}` : "/search", req.url);
    if (!code) {
      for (const k of ["religion", "city"]) {
        const v = req.nextUrl.searchParams.get(k);
        if (v) url.searchParams.set(k, v);
      }
    }
    return NextResponse.redirect(url);
  }

  if (matches(pathname, GUEST_ONLY)) {
    // Pages send `?session=expired` when the DB rejects a token whose signature
    // is still valid (blocked / revoked). Drop the cookie to avoid a redirect loop.
    if (req.nextUrl.searchParams.get("session") === "expired") {
      const res = NextResponse.next();
      res.cookies.delete(SESSION_COOKIE);
      return res;
    }
    if (session) return NextResponse.redirect(new URL(homePathFor(session.role), req.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/account/:path*",
    "/admin/:path*",
    "/two-factor",
    "/matches/:path*",
    "/search/:path*",
    "/profile/:path*",
    "/checkout/:path*",
    "/browse/:path*",
    "/login",
    "/register",
    "/verify-email",
    "/forgot-password",
  ],
};
