import type { NextRequest } from "next/server";
import { ok, parseJson, route } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { messageReportSchema } from "@/lib/validation/account";
import { reportMessage } from "@/server/services/report.service";

/** POST /api/v1/messages/:id/report — report a message you received. */
export const POST = route(async (req: NextRequest, ctx: RouteContext<"/api/v1/messages/[id]/report">) => {
  const user = await requireUser(req);
  const { id } = await ctx.params;
  const input = await parseJson(req, messageReportSchema);
  await reportMessage(user, id, input);
  // Whether it led to an automatic hide is not the reporter's business.
  return ok({ reported: true }, { status: 201 });
});
