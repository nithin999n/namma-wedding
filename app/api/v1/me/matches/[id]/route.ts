import type { NextRequest } from "next/server";
import { ok, route } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { getMyMatch } from "@/server/services/match.service";

/** GET /api/v1/me/matches/:id — one of your own matches: who confirmed the wedding, and your success story. */
export const GET = route(async (req: NextRequest, ctx: RouteContext<"/api/v1/me/matches/[id]">) => {
  const user = await requireUser(req);
  return ok(await getMyMatch(user.id, (await ctx.params).id));
});
