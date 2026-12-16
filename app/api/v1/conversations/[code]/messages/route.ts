import type { NextRequest } from "next/server";
import { ok, parseJson, route } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { sendMessageSchema } from "@/lib/validation/account";
import { sendMessage } from "@/server/services/message.service";

/**
 * POST /api/v1/conversations/:profileCode/messages — send a message. Needs an accepted interest; a paid member
 * sends the first one; free members cannot send contact details.
 */
export const POST = route(async (req: NextRequest, ctx: RouteContext<"/api/v1/conversations/[code]/messages">) => {
  const user = await requireUser(req);
  const { code } = await ctx.params;
  const { body } = await parseJson(req, sendMessageSchema);
  return ok(await sendMessage(user, code, body), { status: 201 });
});
