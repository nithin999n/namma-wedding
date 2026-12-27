import type { NextRequest } from "next/server";
import { z } from "zod";
import { ok, route } from "@/server/http";
import { requireAdmin } from "@/server/auth/session";
import { parseQuery } from "@/lib/validation/admin";
import { listAdminNotifications } from "@/server/services/admin-notification.service";

const schema = z.object({ page: z.coerce.number().int().min(1).max(10_000).catch(1).default(1) });

/** GET /api/v1/admin/notifications?page= — your bell: unread reports first, then newest first. ADMIN only. */
export const GET = route(async (req: NextRequest) => {
  const admin = await requireAdmin(req);
  return ok(await listAdminNotifications(admin.id, parseQuery(schema, req.nextUrl.searchParams).page));
});
