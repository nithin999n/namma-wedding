import type { NextRequest } from "next/server";
import { ok, route } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { deleteMyPhoto } from "@/server/services/photo.service";

/** DELETE /api/v1/me/photos/:id — deletes the photo and its files. Returns the updated list. */
export const DELETE = route(async (req: NextRequest, ctx: RouteContext<"/api/v1/me/photos/[id]">) => {
  const user = await requireUser(req);
  const { id } = await ctx.params;
  return ok(await deleteMyPhoto(user.id, id));
});
