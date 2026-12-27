import "server-only";
import type { NextRequest } from "next/server";
import { ok } from "@/server/http";
import type { AuthSuccess } from "@/lib/api-types";
import { setSessionCookie, wantsBearerToken } from "@/server/auth/session";

/**
 * Web: the JWT goes only into the httpOnly cookie.
 * Mobile (`X-Client: mobile`): the JWT is returned in the body for use as a Bearer token.
 */
export function authResponse(req: NextRequest, result: AuthSuccess & { token: string }) {
  const bearer = wantsBearerToken(req);
  const { token, ...rest } = result;
  const body: AuthSuccess = bearer ? { ...rest, token } : rest;
  const res = ok(body);
  res.headers.set("Cache-Control", "no-store");
  if (!bearer) setSessionCookie(res, token);
  return res;
}
