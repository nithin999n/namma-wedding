import type { NextRequest } from "next/server";
import { ok, route } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { confirmMarriage, undoMarriage } from "@/server/services/match.service";

/** POST /api/v1/me/matches/:id/married — "We're getting married!". When both members said it, the match is Engaged. */
export const POST = route(async (req: NextRequest, ctx: RouteContext<"/api/v1/me/matches/[id]/married">) => {
  const user = await requireUser(req);
  return ok(await confirmMarriage(user.id, (await ctx.params).id));
});

/** DELETE — take it back, while the other member has not confirmed yet. */
export const DELETE = route(async (req: NextRequest, ctx: RouteContext<"/api/v1/me/matches/[id]/married">) => {
  const user = await requireUser(req);
  return ok(await undoMarriage(user.id, (await ctx.params).id));
});
