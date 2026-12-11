import type { NextRequest } from "next/server";
import { ok, route } from "@/server/http";
import { clearSessionCookie, getAuth } from "@/server/auth/session";
import { revokeAllSessions } from "@/server/services/auth.service";

/**
 * POST /api/v1/auth/logout — clears the web cookie.
 * `?all=1` also revokes every token issued to the account (all devices, incl. mobile).
 */
export const POST = route(async (req: NextRequest) => {
  if (req.nextUrl.searchParams.get("all") === "1") {
    const user = await getAuth(req);
    if (user) await revokeAllSessions(user.id);
  }
  const res = ok({ loggedOut: true });
  clearSessionCookie(res);
  return res;
});
