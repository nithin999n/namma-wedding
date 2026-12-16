import type { NextRequest } from "next/server";
import { ok, route } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { unblockMember } from "@/server/services/block.service";

/** DELETE /api/v1/blocks/:profileCode — unblock a member you blocked. */
export const DELETE = route(async (req: NextRequest, ctx: RouteContext<"/api/v1/blocks/[code]">) => {
  const user = await requireUser(req);
  const { code } = await ctx.params;
  return ok(await unblockMember(user.id, code));
});
