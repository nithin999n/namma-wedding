import type { NextRequest } from "next/server";
import { route } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { readMyStoryPhoto } from "@/server/services/story.service";

/** GET /api/v1/me/matches/:id/story/photo — the photo of your own story, published or not. The two members only. */
export const GET = route(async (req: NextRequest, ctx: RouteContext<"/api/v1/me/matches/[id]/story/photo">) => {
  const user = await requireUser(req);
  const data = await readMyStoryPhoto(user.id, (await ctx.params).id);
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
