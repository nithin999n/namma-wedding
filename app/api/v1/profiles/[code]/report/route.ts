import type { NextRequest } from "next/server";
import { ok, parseJson, route } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { reportSchema } from "@/lib/validation/report";
import { reportProfile } from "@/server/services/report.service";

/**
 * POST /api/v1/profiles/:code/report — { reason, details? }. Any member who can see the profile.
 * After open reports from 3 different members the profile is hidden until the team checks it.
 * The response never says whether this report hid the profile.
 */
export const POST = route(async (req: NextRequest, ctx: RouteContext<"/api/v1/profiles/[code]/report">) => {
  const user = await requireUser(req);
  const { code } = await ctx.params;
  const input = await parseJson(req, reportSchema);
  await reportProfile(user, code, input);
  return ok({ received: true }, { status: 201 });
});
