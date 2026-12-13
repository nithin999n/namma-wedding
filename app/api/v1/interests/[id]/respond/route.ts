import type { NextRequest } from "next/server";
import { z } from "zod";
import { ok, parseJson, route } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { respondToInterest } from "@/server/services/interest.service";

const respondSchema = z.object({ decision: z.enum(["ACCEPT", "DECLINE"]) });

/** POST /api/v1/interests/:id/respond — accept or decline an interest you received. */
export const POST = route(async (req: NextRequest, ctx: RouteContext<"/api/v1/interests/[id]/respond">) => {
  const user = await requireUser(req);
  const { id } = await ctx.params;
  const { decision } = await parseJson(req, respondSchema);
  return ok(await respondToInterest(user.id, id, decision));
});
