import type { NextRequest } from "next/server";
import { ok, route } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { revealContact } from "@/server/services/profile-view.service";

/** POST /api/v1/profiles/:code/contact — paid members: reveal phone and email (uses one contact view unless free). */
export const POST = route(async (req: NextRequest, ctx: RouteContext<"/api/v1/profiles/[code]/contact">) => {
  const user = await requireUser(req);
  const { code } = await ctx.params;
  return ok(await revealContact(user.id, code));
});
