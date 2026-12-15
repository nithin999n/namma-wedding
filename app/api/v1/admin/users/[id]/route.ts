import type { NextRequest } from "next/server";
import { AppError, ok, route } from "@/server/http";
import { requireAdmin } from "@/server/auth/session";
import { ErrorCode } from "@/lib/api-types";
import { getUserDetail } from "@/server/services/admin-users.service";

/** GET /api/v1/admin/users/:id — everything about one member (profile state, reports, orders, membership). ADMIN only. */
export const GET = route(async (req: NextRequest, ctx: RouteContext<"/api/v1/admin/users/[id]">) => {
  await requireAdmin(req);
  const { id } = await ctx.params;
  const user = await getUserDetail(id);
  if (!user) throw new AppError(ErrorCode.NOT_FOUND, "Member not found.", 404);
  return ok(user);
});
