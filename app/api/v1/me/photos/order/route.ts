import type { NextRequest } from "next/server";
import { z } from "zod";
import { ok, parseJson, route } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { MAX_PHOTOS } from "@/lib/photo-rules";
import { reorderMyPhotos } from "@/server/services/photo.service";

const schema = z.object({ ids: z.array(z.string().min(1).max(40)).min(1).max(MAX_PHOTOS) });

/** PATCH /api/v1/me/photos/order — { ids } in the new order (every photo of the member, once). */
export const PATCH = route(async (req: NextRequest) => {
  const user = await requireUser(req);
  const { ids } = await parseJson(req, schema);
  return ok(await reorderMyPhotos(user.id, ids));
});
