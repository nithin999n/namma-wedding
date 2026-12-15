import type { NextRequest } from "next/server";
import { AppError, ok, route } from "@/server/http";
import { ErrorCode } from "@/lib/api-types";
import { getPreview } from "@/server/services/showcase.service";

/** GET /api/v1/public/profiles/:code — one public preview (no login), or 404 if the member is not shown publicly. */
export const GET = route(async (_req: NextRequest, ctx: RouteContext<"/api/v1/public/profiles/[code]">) => {
  const { code } = await ctx.params;
  const preview = await getPreview(code);
  if (!preview) throw new AppError(ErrorCode.NOT_FOUND, "Profile not found.", 404);
  const res = ok(preview);
  res.headers.set("X-Robots-Tag", "noindex");
  return res;
});
