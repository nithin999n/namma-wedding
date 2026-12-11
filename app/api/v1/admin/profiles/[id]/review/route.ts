import type { NextRequest } from "next/server";
import { z } from "zod";
import { ok, parseJson, route } from "@/server/http";
import { requireAdmin } from "@/server/auth/session";
import { reviewProfile } from "@/server/services/admin.service";

const reviewSchema = z.object({
  decision: z.enum(["APPROVE", "REJECT"]),
  reason: z.string().trim().max(500, "Keep the reason under 500 characters").optional().nullable(),
});

/** POST /api/v1/admin/profiles/:id/review — approve a profile, or reject it with a reason. ADMIN only. */
export const POST = route(async (req: NextRequest, ctx: RouteContext<"/api/v1/admin/profiles/[id]/review">) => {
  const admin = await requireAdmin(req);
  const { id } = await ctx.params;
  const input = await parseJson(req, reviewSchema);
  await reviewProfile({ adminId: admin.id, profileId: id, decision: input.decision, reason: input.reason });
  return ok({ id, status: input.decision === "APPROVE" ? "APPROVED" : "REJECTED" });
});
