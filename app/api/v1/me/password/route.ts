import type { NextRequest } from "next/server";
import { ok, parseJson, route } from "@/server/http";
import { requireUser, setSessionCookie, wantsBearerToken } from "@/server/auth/session";
import { changePasswordSchema } from "@/lib/validation/account";
import { changePassword } from "@/server/services/account.service";

/**
 * POST /api/v1/me/password — change password (current one required). Other devices are signed out; this one gets
 * a fresh session (cookie, or `token` in the body for the mobile app).
 */
export const POST = route(async (req: NextRequest) => {
  const user = await requireUser(req);
  const input = await parseJson(req, changePasswordSchema);
  const { token } = await changePassword(user, input.currentPassword, input.newPassword);
  const bearer = wantsBearerToken(req);
  const res = ok(bearer ? { changed: true, token } : { changed: true });
  res.headers.set("Cache-Control", "no-store");
  if (!bearer) setSessionCookie(res, token);
  return res;
});
