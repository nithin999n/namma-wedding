import type { NextRequest } from "next/server";
import { route } from "@/server/http";
import { requireAdmin } from "@/server/auth/session";
import { readStoryPhotoForAdmin } from "@/server/services/story.service";

/** GET /api/v1/admin/matches/:id/story/photo — the story's photo, for the review. ADMIN only. */
export const GET = route(async (req: NextRequest, ctx: RouteContext<"/api/v1/admin/matches/[id]/story/photo">) => {
  await requireAdmin(req);
  const data = await readStoryPhotoForAdmin((await ctx.params).id);
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": "image/webp",
      "Content-Length": String(data.length),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": "inline",
      "Cross-Origin-Resource-Policy": "same-origin",
    },
  });
});
