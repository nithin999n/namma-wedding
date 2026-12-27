import type { NextRequest } from "next/server";
import { AppError, ok, route } from "@/server/http";
import { requireAdmin } from "@/server/auth/session";
import { ErrorCode } from "@/lib/api-types";
import { getMatchDetail, logMatchView, matchForApi } from "@/server/services/admin-matches.service";

/** GET /api/v1/admin/matches/:id — both full profiles, contact details, timeline and notes; never chat messages. ADMIN only; each view is logged. */
export const GET = route(async (req: NextRequest, ctx: RouteContext<"/api/v1/admin/matches/[id]">) => {
  const admin = await requireAdmin(req);
  const m = await getMatchDetail((await ctx.params).id);
  if (!m) throw new AppError(ErrorCode.NOT_FOUND, "Match not found.", 404);
  await logMatchView(admin.id, m);
  return ok(matchForApi(m));
});
