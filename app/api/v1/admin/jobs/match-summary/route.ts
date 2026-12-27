import type { NextRequest } from "next/server";
import { ok, route } from "@/server/http";
import { requireAdmin } from "@/server/auth/session";
import { runMatchSummary } from "@/server/services/admin-matches.service";

/** POST /api/v1/admin/jobs/match-summary — send today's summary of new matches now, if it was not sent yet. ADMIN only. */
export const POST = route(async (req: NextRequest) => {
  await requireAdmin(req);
  return ok(await runMatchSummary(new Date(), { anyHour: true }));
});
