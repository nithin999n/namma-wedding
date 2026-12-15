import type { NextRequest } from "next/server";
import { ok, parseJson, route } from "@/server/http";
import { requireAdmin } from "@/server/auth/session";
import { planInputSchema } from "@/lib/validation/admin";
import { updatePlan } from "@/server/services/admin-plans.service";

/** PATCH /api/v1/admin/plans/:id — edit a plan (existing memberships keep what they bought). ADMIN only. */
export const PATCH = route(async (req: NextRequest, ctx: RouteContext<"/api/v1/admin/plans/[id]">) => {
  const admin = await requireAdmin(req);
  const { id } = await ctx.params;
  return ok(await updatePlan(admin.id, id, await parseJson(req, planInputSchema)));
});
