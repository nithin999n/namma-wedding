import type { NextRequest } from "next/server";
import { ok, route } from "@/server/http";
import { requireAdmin } from "@/server/auth/session";
import { adminBellSummary } from "@/server/services/admin-notification.service";

/** GET /api/v1/admin/notifications/summary — unread counts, polled by the bell. Does not keep the admin session alive. */
export const GET = route(async (req: NextRequest) => {
  const admin = await requireAdmin(req, { background: true });
  const res = ok(await adminBellSummary(admin.id));
  res.headers.set("Cache-Control", "no-store");
  return res;
});
