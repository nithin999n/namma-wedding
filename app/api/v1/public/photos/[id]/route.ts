import type { NextRequest } from "next/server";
import { route } from "@/server/http";
import { readVisitorPhoto } from "@/server/services/showcase.service";

/**
 * GET /api/v1/public/photos/:id — the main photo of a profile in the public preview, for visitors (no login).
 * A tiny server-blurred image unless the member chose to show it clearly. Anything else is "not found".
 */
export const GET = route(async (_req: NextRequest, ctx: RouteContext<"/api/v1/public/photos/[id]">) => {
  const { id } = await ctx.params;
  const { data, blurred } = await readVisitorPhoto(id);
  return new Response(new Uint8Array(data), {
    status: 200,
    headers: {
      "Content-Type": "image/webp",
      "Content-Length": String(data.length),
      // Short, so turning the preview off takes effect within minutes even in a browser cache.
      "Cache-Control": "public, max-age=300",
      "X-Content-Type-Options": "nosniff",
      "Cross-Origin-Resource-Policy": "same-origin",
      "X-Robots-Tag": "noindex",
      "X-Photo-Blurred": blurred ? "1" : "0",
    },
  });
});
