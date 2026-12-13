import type { NextRequest } from "next/server";
import { ok, route } from "@/server/http";
import { requireAdmin } from "@/server/auth/session";
import { listPendingPhotos } from "@/server/services/photo.service";

/** GET /api/v1/admin/photos — photos waiting for review, oldest first. ADMIN only. */
export const GET = route(async (req: NextRequest) => {
  await requireAdmin(req);
  return ok(await listPendingPhotos(100));
});
