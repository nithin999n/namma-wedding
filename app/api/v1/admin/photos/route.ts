import type { NextRequest } from "next/server";
import { ok, route } from "@/server/http";
import { requireAdmin } from "@/server/auth/session";
import { parseQuery, photoFilterSchema } from "@/lib/validation/admin";
import { photoGallery } from "@/server/services/photo.service";

/** GET /api/v1/admin/photos?tab=all|new|reported|removed&page= — every member photo, newest first. ADMIN only. */
export const GET = route(async (req: NextRequest) => {
  await requireAdmin(req);
  const f = parseQuery(photoFilterSchema, req.nextUrl.searchParams);
  return ok(await photoGallery(f.tab, f.page));
});
