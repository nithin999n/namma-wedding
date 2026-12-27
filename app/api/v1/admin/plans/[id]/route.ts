import type { NextRequest } from "next/server";
import { ok, parseJson, route } from "@/server/http";
import { requireSuperAdmin } from "@/server/auth/session";
import { requireFreshCode } from "@/server/services/two-factor.service";
import { planInputSchema } from "@/lib/validation/admin";
import { updatePlan } from "@/server/services/admin-plans.service";

/** PATCH /api/v1/admin/plans/:id — edit a plan (existing memberships keep what they bought). SUPER_ADMIN only, with a fresh code. */
export const PATCH = route(async (req: NextRequest, ctx: RouteContext<"/api/v1/admin/plans/[id]">) => {
  const admin = await requireSuperAdmin(req);
  const { id } = await ctx.params;
  const input = await parseJson(req, planInputSchema);
  await requireFreshCode(req, admin);
  return ok(await updatePlan(admin.id, id, input));
});
