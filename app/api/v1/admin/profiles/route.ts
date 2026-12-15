import type { NextRequest } from "next/server";
import { ok, route } from "@/server/http";
import { requireAdmin } from "@/server/auth/session";
import { listNewProfiles } from "@/server/services/admin.service";

/** GET /api/v1/admin/profiles — profiles published in the last 7 days, newest first, to spot-check. ADMIN only. */
export const GET = route(async (req: NextRequest) => {
  await requireAdmin(req);
  return ok(await listNewProfiles(100));
});
