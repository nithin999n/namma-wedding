import type { NextRequest } from "next/server";
import { AppError, ok, route } from "@/server/http";
import { requireAdmin } from "@/server/auth/session";
import { ErrorCode } from "@/lib/api-types";
import { isSuperAdmin } from "@/lib/roles";
import { getMyProfile } from "@/server/services/profile.service";
import { getUserDetail } from "@/server/services/admin-users.service";

/** GET /api/v1/admin/users/:id — everything about one member (profile state, reports, orders, membership). ADMIN only. */
export const GET = route(async (req: NextRequest, ctx: RouteContext<"/api/v1/admin/users/[id]">) => {
  const admin = await requireAdmin(req);
  const { id } = await ctx.params;
  const user = await getUserDetail(id);
  if (!user) throw new AppError(ErrorCode.NOT_FOUND, "Member not found.", 404);
  // Everything the member filled in (income, family, horoscope, preferences…) goes to super admins only.
  return ok(isSuperAdmin(admin.role) ? { ...user, fullProfile: await getMyProfile(id) } : user);
});
