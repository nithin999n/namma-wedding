import type { NextRequest } from "next/server";
import { ok, route } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { getOrderStatus } from "@/server/services/payment.service";

/** GET /api/v1/orders/:id — your order's status (verified with the gateway if still pending). */
export const GET = route(async (req: NextRequest, ctx: RouteContext<"/api/v1/orders/[id]">) => {
  const user = await requireUser(req);
  const { id } = await ctx.params;
  return ok(await getOrderStatus(user.id, id));
});
