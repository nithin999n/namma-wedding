import type { NextRequest } from "next/server";
import { AppError, route } from "@/server/http";
import { requireAdmin } from "@/server/auth/session";
import { ErrorCode } from "@/lib/api-types";
import { readPhotoForAdmin } from "@/server/services/photo.service";

/** GET /api/v1/admin/photos/:id/lg | /th — any member photo (private and removed ones too). ADMIN only, checked on every request. */
export const GET = route(async (req: NextRequest, ctx: RouteContext<"/api/v1/admin/photos/[id]/[size]">) => {
  await requireAdmin(req);
  const { id, size } = await ctx.params;
  if (size !== "lg" && size !== "th") throw new AppError(ErrorCode.NOT_FOUND, "Photo not found.", 404);
  const data = await readPhotoForAdmin(id, size);
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": "image/webp",
      "Content-Length": String(data.length),
      // Nothing stays in the browser after the admin logs out.
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": "inline",
      "Cross-Origin-Resource-Policy": "same-origin",
    },
  });
});
