import type { NextRequest } from "next/server";
import { ok, route } from "@/server/http";
import { clearSessionCookie, requireAdmin } from "@/server/auth/session";
import { requireFreshCode, resetTwoFactor } from "@/server/services/two-factor.service";

/** POST /api/v1/admin/security/reset — remove your own authenticator (new phone). Logs you out; you set it up again at the next login. Fresh code needed. */
export const POST = route(async (req: NextRequest) => {
  const admin = await requireAdmin(req);
  await requireFreshCode(req, admin);
  await resetTwoFactor({ actorId: admin.id, userId: admin.id, email: admin.email });
  const res = ok({ reset: true });
  clearSessionCookie(res);
  return res;
});
