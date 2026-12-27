import type { NextRequest } from "next/server";
import { z } from "zod";
import { ok, parseJson, route } from "@/server/http";
import { requireAdmin } from "@/server/auth/session";
import { markAdminNotificationsRead } from "@/server/services/admin-notification.service";

const schema = z.union([z.object({ all: z.literal(true) }), z.object({ ids: z.array(z.string().min(1).max(40)).min(1).max(100) })]);

/** POST /api/v1/admin/notifications/read — { ids: [...] } or { all: true }. Only your own. ADMIN only. */
export const POST = route(async (req: NextRequest) => {
  const admin = await requireAdmin(req);
  const input = await parseJson(req, schema);
  return ok({ marked: await markAdminNotificationsRead(admin.id, "all" in input ? "ALL" : input.ids) });
});
