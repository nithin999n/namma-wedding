import type { NextRequest } from "next/server";
import { ok, route } from "@/server/http";
import { requireAdmin } from "@/server/auth/session";
import { resetUserRateLimits } from "@/server/services/admin-users.service";

/** POST /api/v1/admin/users/:id/reset-limits — lift the code / sign-in limits on this member's email. ADMIN only. */
export const POST = route(async (req: NextRequest, ctx: RouteContext<"/api/v1/admin/users/[id]/reset-limits">) => {
  const admin = await requireAdmin(req);
  const { id } = await ctx.params;
  return ok({ cleared: await resetUserRateLimits({ adminId: admin.id, userId: id }) });
});
