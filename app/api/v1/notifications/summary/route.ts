import type { NextRequest } from "next/server";
import { ok, route } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { unreadCounts } from "@/server/services/notification.service";

/** GET /api/v1/notifications/summary — unread counts for the bell and Messages badges (polled). */
export const GET = route(async (req: NextRequest) => {
  const user = await requireUser(req);
  const res = ok(await unreadCounts(user.id));
  res.headers.set("Cache-Control", "no-store");
  return res;
});
