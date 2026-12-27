import type { NextRequest } from "next/server";
import { ok, parseJson, route } from "@/server/http";
import { requireAdmin } from "@/server/auth/session";
import { storyReviewSchema } from "@/lib/match-rules";
import { reviewStory } from "@/server/services/story.service";

/** POST /api/v1/admin/matches/:id/story — { action: "APPROVE" } or { action: "REJECT", reason }. Approving needs both members' agreement. ADMIN only. */
export const POST = route(async (req: NextRequest, ctx: RouteContext<"/api/v1/admin/matches/[id]/story">) => {
  const admin = await requireAdmin(req);
  const { id } = await ctx.params;
  const decision = await parseJson(req, storyReviewSchema);
  await reviewStory({ adminId: admin.id, matchId: id, decision });
  return ok({ id, action: decision.action });
});
