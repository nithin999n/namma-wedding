import type { NextRequest } from "next/server";
import { z } from "zod";
import { ok, parseJson, route } from "@/server/http";
import { requireAdmin } from "@/server/auth/session";
import { requireFreshCode } from "@/server/services/two-factor.service";
import { softDeleteUser } from "@/server/services/admin-users.service";

/** POST /api/v1/admin/users/:id/delete — { reason? } soft delete (payment records are kept). ADMIN only, with a fresh authenticator code. */
export const POST = route(async (req: NextRequest, ctx: RouteContext<"/api/v1/admin/users/[id]/delete">) => {
  const admin = await requireAdmin(req);
  const { id } = await ctx.params;
  const { reason } = await parseJson(req, z.object({ reason: z.string().trim().max(300).optional() }));
  await requireFreshCode(req, admin);
  await softDeleteUser({ adminId: admin.id, userId: id, reason });
  return ok({ id, status: "DELETED" });
});
