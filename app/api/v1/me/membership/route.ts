import type { NextRequest } from "next/server";
import { ok, route } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { getActiveMembership } from "@/server/services/profile.service";

/** GET /api/v1/me/membership — current plan, expiry and contact views (null for free members). */
export const GET = route(async (req: NextRequest) => {
  const user = await requireUser(req);
  const m = await getActiveMembership(user.id);
  return ok(m ? { ...m, contactViewsLeft: Math.max(0, m.contactViewLimit - m.contactViewsUsed) } : null);
});
