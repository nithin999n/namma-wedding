import type { NextRequest } from "next/server";
import { ok, parseJson, route } from "@/server/http";
import { requireAdmin } from "@/server/auth/session";
import { emailOnlySchema } from "@/lib/validation/auth";
import { clearRateLimitsForEmail } from "@/server/services/rate-limit.service";

/** POST /api/v1/admin/rate-limits/clear — lift the code, verification and sign-in limits for one email. ADMIN only. */
export const POST = route(async (req: NextRequest) => {
  await requireAdmin(req);
  const { email } = await parseJson(req, emailOnlySchema);
  const cleared = await clearRateLimitsForEmail(email);
  return ok({ email, cleared });
});
