import type { NextRequest } from "next/server";
import { ok, parseJson, route } from "@/server/http";
import { requireAdmin } from "@/server/auth/session";
import { disableMemberSchema } from "@/lib/validation/admin";
import { disableMember } from "@/server/services/admin.service";

/** POST /api/v1/admin/users/:id/disable — { reason }: logged out everywhere, out of search, and emailed the reason. ADMIN only. */
export const POST = route(async (req: NextRequest, ctx: RouteContext<"/api/v1/admin/users/[id]/disable">) => {
  const admin = await requireAdmin(req);
  const { id } = await ctx.params;
  const { reason } = await parseJson(req, disableMemberSchema);
  await disableMember({ adminId: admin.id, userId: id, reason });
  return ok({ id, status: "BLOCKED" });
});
