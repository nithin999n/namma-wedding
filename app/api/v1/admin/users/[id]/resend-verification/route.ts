import type { NextRequest } from "next/server";
import { ok, route } from "@/server/http";
import { requireAdmin } from "@/server/auth/session";
import { adminResendVerification } from "@/server/services/admin-users.service";

/** POST /api/v1/admin/users/:id/resend-verification — email a new verification code. ADMIN only. */
export const POST = route(async (req: NextRequest, ctx: RouteContext<"/api/v1/admin/users/[id]/resend-verification">) => {
  const admin = await requireAdmin(req);
  const { id } = await ctx.params;
  await adminResendVerification({ adminId: admin.id, userId: id });
  return ok({ sent: true });
});
