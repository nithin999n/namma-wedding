import type { NextRequest } from "next/server";
import { ok, route } from "@/server/http";
import { requireAdmin } from "@/server/auth/session";
import { runMembershipJobs } from "@/server/services/membership-jobs.service";

/** POST /api/v1/admin/jobs/membership — run the membership job now (expire ended plans, send reminders). */
export const POST = route(async (req: NextRequest) => {
  await requireAdmin(req);
  return ok(await runMembershipJobs());
});
