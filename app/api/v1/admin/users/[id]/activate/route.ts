import type { NextRequest } from "next/server";
import { ok, route } from "@/server/http";
import { requireAdmin } from "@/server/auth/session";
import { activateMember } from "@/server/services/admin.service";

/** POST /api/v1/admin/users/:id/activate — undo a disable: the member can log in, the profile is back, and they are emailed. ADMIN only. */
export const POST = route(async (req: NextRequest, ctx: RouteContext<"/api/v1/admin/users/[id]/activate">) => {
  const admin = await requireAdmin(req);
  const { id } = await ctx.params;
  return ok({ id, ...(await activateMember({ adminId: admin.id, userId: id })) });
});
