import type { NextRequest } from "next/server";
import { ok, route } from "@/server/http";
import { requireAdmin } from "@/server/auth/session";
import { listReportedProfiles } from "@/server/services/report.service";

/** GET /api/v1/admin/reports — profiles with open member reports, automatically hidden ones first. ADMIN only. */
export const GET = route(async (req: NextRequest) => {
  await requireAdmin(req);
  return ok(await listReportedProfiles(100));
});
