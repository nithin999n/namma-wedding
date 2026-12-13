import type { NextRequest } from "next/server";
import { ok, route } from "@/server/http";
import { requireAdmin } from "@/server/auth/session";
import { listActiveMembershipsForAdmin } from "@/server/services/payment.service";

/** GET /api/v1/admin/memberships — active (and upcoming) memberships. ADMIN only. */
export const GET = route(async (req: NextRequest) => {
  await requireAdmin(req);
  return ok(await listActiveMembershipsForAdmin());
});
