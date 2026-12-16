import type { NextRequest } from "next/server";
import { ok, route } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { listNotifications } from "@/server/services/notification.service";

/** GET /api/v1/notifications?before=<ISO time> — the bell, newest first (30 at a time). */
export const GET = route(async (req: NextRequest) => {
  const user = await requireUser(req);
  return ok(await listNotifications(user.id, req.nextUrl.searchParams.get("before")));
});
