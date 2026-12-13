import type { NextRequest } from "next/server";
import { z } from "zod";
import { ok, parseJson, route } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { simulateMockPayment } from "@/server/services/payment.service";

const schema = z.object({ outcome: z.enum(["SUCCESS", "FAILED"]) });

/** POST /api/v1/payments/test/:orderId — test gateway only: simulate paying for your own order. */
export const POST = route(async (req: NextRequest, ctx: RouteContext<"/api/v1/payments/test/[orderId]">) => {
  const user = await requireUser(req);
  const { orderId } = await ctx.params;
  const { outcome } = await parseJson(req, schema);
  return ok(await simulateMockPayment(user.id, orderId, outcome));
});
