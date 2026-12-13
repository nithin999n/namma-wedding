import type { NextRequest } from "next/server";
import { ok, route } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { setPrimaryPhoto } from "@/server/services/photo.service";

/** POST /api/v1/me/photos/:id/primary — make this the main photo. */
export const POST = route(async (req: NextRequest, ctx: RouteContext<"/api/v1/me/photos/[id]/primary">) => {
  const user = await requireUser(req);
  const { id } = await ctx.params;
  return ok(await setPrimaryPhoto(user.id, id));
});
