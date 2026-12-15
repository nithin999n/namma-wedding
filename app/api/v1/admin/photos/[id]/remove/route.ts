import type { NextRequest } from "next/server";
import { z } from "zod";
import { ok, parseJson, route } from "@/server/http";
import { requireAdmin } from "@/server/auth/session";
import { removePhoto } from "@/server/services/photo.service";

const removeSchema = z.object({
  reason: z.string().trim().min(1, "Please give a reason so the member knows why").max(500, "Keep the reason under 500 characters"),
});

/** POST /api/v1/admin/photos/:id/remove — { reason }. Hides the photo from everyone else; the member is emailed the reason. ADMIN only. */
export const POST = route(async (req: NextRequest, ctx: RouteContext<"/api/v1/admin/photos/[id]/remove">) => {
  const admin = await requireAdmin(req);
  const { id } = await ctx.params;
  const input = await parseJson(req, removeSchema);
  await removePhoto({ adminId: admin.id, photoId: id, reason: input.reason });
  return ok({ id, status: "REMOVED" });
});
