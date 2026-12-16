import type { NextRequest } from "next/server";
import { ok, route } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { getThread } from "@/server/services/message.service";

/**
 * GET /api/v1/conversations/:profileCode — the conversation with one member, marked read.
 * `?after=<ISO time>` for polling (messages from then on), `?before=<ISO time>` for older messages,
 * `?read=0` to look without marking it read.
 */
export const GET = route(async (req: NextRequest, ctx: RouteContext<"/api/v1/conversations/[code]">) => {
  const user = await requireUser(req);
  const { code } = await ctx.params;
  const q = req.nextUrl.searchParams;
  const res = ok(await getThread(user.id, code, { after: q.get("after"), before: q.get("before"), markRead: q.get("read") !== "0" }));
  res.headers.set("Cache-Control", "no-store");
  return res;
});
