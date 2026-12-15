import type { NextRequest } from "next/server";
import { ok, route } from "@/server/http";
import { requireAdmin } from "@/server/auth/session";
import { listNewPhotos } from "@/server/services/photo.service";

/** GET /api/v1/admin/photos — newest live photos first, to spot-check. ADMIN only. */
export const GET = route(async (req: NextRequest) => {
  await requireAdmin(req);
  return ok(await listNewPhotos(100));
});
