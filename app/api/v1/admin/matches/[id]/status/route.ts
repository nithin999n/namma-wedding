import type { NextRequest } from "next/server";
import { ok, parseJson, route } from "@/server/http";
import { requireAdmin } from "@/server/auth/session";
import { matchStatusSchema } from "@/lib/match-rules";
import { setMatchStatus } from "@/server/services/admin-matches.service";

/** POST /api/v1/admin/matches/:id/status — { status, note? }. Kept in the match's history with who and when. ADMIN only. */
export const POST = route(async (req: NextRequest, ctx: RouteContext<"/api/v1/admin/matches/[id]/status">) => {
  const admin = await requireAdmin(req);
  const { id } = await ctx.params;
  const { status, note } = await parseJson(req, matchStatusSchema);
  await setMatchStatus({ admin, matchId: id, status, note });
  return ok({ id, status });
});
