import type { NextRequest } from "next/server";
import { AppError, route } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { ErrorCode } from "@/lib/api-types";
import { readPhoto } from "@/server/services/photo.service";

/**
 * GET /api/v1/photos/:id/lg | /th — the processed WebP, after an access check on every request
 * (owner, admin, or a member allowed by the photo's status and privacy setting). Originals are never kept.
 */
export const GET = route(async (req: NextRequest, ctx: RouteContext<"/api/v1/photos/[id]/[size]">) => {
  const user = await requireUser(req);
  const { id, size } = await ctx.params;
  if (size !== "lg" && size !== "th") throw new AppError(ErrorCode.NOT_FOUND, "Photo not found.", 404);

  const data = await readPhoto(user, id, size);
  // Each id + size is a fixed file, so the id is a valid ETag. Still checked above before answering 304.
  const etag = `"${id}-${size}"`;
  const headers = {
    "Content-Type": "image/webp",
    // Private: the browser may keep it briefly, shared caches never.
    "Cache-Control": "private, max-age=300",
    ETag: etag,
    "X-Content-Type-Options": "nosniff",
    "Content-Disposition": "inline",
    "Cross-Origin-Resource-Policy": "same-origin",
  };
  if (req.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers });
  return new Response(new Uint8Array(data), { status: 200, headers: { ...headers, "Content-Length": String(data.length) } });
});
