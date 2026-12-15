import type { NextRequest } from "next/server";
import { ok, parseJson, route } from "@/server/http";
import { requireAdmin } from "@/server/auth/session";
import { emailOnlySchema } from "@/lib/validation/auth";
import { clearRateLimitsForEmail } from "@/server/services/rate-limit.service";
import { logAdminAction } from "@/server/services/admin-log.service";
import { db } from "@/server/db";

/** POST /api/v1/admin/rate-limits/clear — lift the code, verification and sign-in limits for one email. ADMIN only. */
export const POST = route(async (req: NextRequest) => {
  const admin = await requireAdmin(req);
  const { email } = await parseJson(req, emailOnlySchema);
  const cleared = await clearRateLimitsForEmail(email);
  const member = await db.user.findUnique({ where: { email }, select: { id: true } });
  await logAdminAction({ adminId: admin.id, action: "RATE_LIMIT_RESET", targetUserId: member?.id ?? null, targetLabel: email, detail: `${cleared} limit(s) cleared` });
  return ok({ email, cleared });
});
