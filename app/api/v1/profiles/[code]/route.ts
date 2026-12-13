import type { NextRequest } from "next/server";
import { ok, route } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { getProfileView } from "@/server/services/profile-view.service";

/**
 * GET /api/v1/profiles/:code — another member's profile. Free members receive the free fields only
 * (`details: null`, contact LOCKED); locked fields are never part of the response.
 */
export const GET = route(async (req: NextRequest, ctx: RouteContext<"/api/v1/profiles/[code]">) => {
  const user = await requireUser(req);
  const { code } = await ctx.params;
  return ok(await getProfileView(user.id, code));
});
