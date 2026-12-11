import "server-only";
import type { NextRequest } from "next/server";
import { ok } from "@/server/http";
import type { AuthSuccess, PublicUser } from "@/lib/api-types";
import { setSessionCookie, wantsBearerToken } from "@/server/auth/session";

/**
 * Web: the JWT goes only into the httpOnly cookie.
 * Mobile (`X-Client: mobile`): the JWT is returned in the body for use as a Bearer token.
 */
export function authResponse(req: NextRequest, result: { user: PublicUser; token: string }) {
  const bearer = wantsBearerToken(req);
  const body: AuthSuccess = bearer ? { user: result.user, token: result.token } : { user: result.user };
  const res = ok(body);
  res.headers.set("Cache-Control", "no-store");
  if (!bearer) setSessionCookie(res, result.token);
  return res;
}
