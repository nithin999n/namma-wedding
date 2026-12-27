import type { NextRequest } from "next/server";
import { route } from "@/server/http";
import { readPublicStoryPhoto } from "@/server/services/story.service";

/** GET /api/v1/public/stories/:id/photo — only while the story is published (both agreed, approved, not withdrawn). */
export const GET = route(async (_req: NextRequest, ctx: RouteContext<"/api/v1/public/stories/[id]/photo">) => {
  const data = await readPublicStoryPhoto((await ctx.params).id);
  // Not cached: after a member withdraws, no browser or proxy keeps showing it.
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": "image/webp",
      "Content-Length": String(data.length),
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": "inline",
      "Cross-Origin-Resource-Policy": "same-origin",
    },
  });
});
