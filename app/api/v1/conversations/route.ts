import type { NextRequest } from "next/server";
import { ok, route } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { listConversations } from "@/server/services/message.service";

/** GET /api/v1/conversations — the member's conversations, most recent first, with unread counts. */
export const GET = route(async (req: NextRequest) => {
  const user = await requireUser(req);
  return ok(await listConversations(user.id));
});
