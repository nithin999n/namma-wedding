import { NextResponse, type NextRequest } from "next/server";
import { ok, route } from "@/server/http";
import { clearSessionCookie, endAdminSession, getAuth } from "@/server/auth/session";
import { revokeAllSessions } from "@/server/services/auth.service";

/** A native HTML form post: the browser's logout fallback, which navigates instead of reading JSON. */
function isFormPost(req: NextRequest): boolean {
  const type = req.headers.get("content-type")?.toLowerCase() ?? "";
  return type.startsWith("application/x-www-form-urlencoded") || type.startsWith("multipart/form-data");
}

/**
 * POST /api/v1/auth/logout - clears the web cookie.
 * `?all=1` also revokes every token issued to the account (all devices, incl. mobile). If that fails the error is
 * returned and the cookie is kept, so the member can retry.
 * A form post (the browser fallback when the JSON call fails) gets a 303 to the home page instead of JSON.
 */
export const POST = route(async (req: NextRequest) => {
  if (req.nextUrl.searchParams.get("all") === "1") {
    const user = await getAuth(req);
    if (user) await revokeAllSessions(user.id);
  }
  // An admin's session is also closed on the server, so a copied cookie stops working.
  await endAdminSession(req).catch((err: unknown) => console.error("[logout] could not end the admin session:", err instanceof Error ? err.message : err));
  // Relative Location: correct behind nginx whatever host/proto the app itself sees.
  const res = isFormPost(req) ? new NextResponse(null, { status: 303, headers: { Location: "/" } }) : ok({ loggedOut: true });
  clearSessionCookie(res);
  res.headers.set("Cache-Control", "no-store");
  return res;
});
