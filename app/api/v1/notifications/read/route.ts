import type { NextRequest } from "next/server";
import { z } from "zod";
import { ok, parseJson, route } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { markNotificationsRead } from "@/server/services/notification.service";

const schema = z.union([z.object({ all: z.literal(true) }), z.object({ ids: z.array(z.string().min(1).max(40)).min(1).max(100) })]);

/** POST /api/v1/notifications/read — `{ ids: [...] }` or `{ all: true }`. */
export const POST = route(async (req: NextRequest) => {
  const user = await requireUser(req);
  const input = await parseJson(req, schema);
  return ok({ marked: await markNotificationsRead(user.id, "all" in input ? "ALL" : input.ids) });
});
