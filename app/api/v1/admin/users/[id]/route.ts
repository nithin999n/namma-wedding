import type { NextRequest } from "next/server";
import { AppError, ok, route } from "@/server/http";
import { requireAdmin } from "@/server/auth/session";
import { ErrorCode } from "@/lib/api-types";
import { getMyProfile } from "@/server/services/profile.service";
import { getUserDetail, logMemberView } from "@/server/services/admin-users.service";

/** GET /api/v1/admin/users/:id — everything about one member: every profile field, contact details, photos, reports, orders, logins, notes. ADMIN only; each view is logged. */
export const GET = route(async (req: NextRequest, ctx: RouteContext<"/api/v1/admin/users/[id]">) => {
  const admin = await requireAdmin(req);
  const { id } = await ctx.params;
  const user = await getUserDetail(id);
  if (!user) throw new AppError(ErrorCode.NOT_FOUND, "Member not found.", 404);
  await logMemberView(admin.id, user);
  return ok({ ...user, fullProfile: await getMyProfile(id) });
});
