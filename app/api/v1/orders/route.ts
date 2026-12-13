import type { NextRequest } from "next/server";
import { z } from "zod";
import { ok, parseJson, route } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { createOrderForPlan } from "@/server/services/payment.service";

const orderSchema = z.object({ planCode: z.string().trim().min(1).max(40) });

/** POST /api/v1/orders — start buying a plan; returns where to pay. */
export const POST = route(async (req: NextRequest) => {
  const user = await requireUser(req);
  const { planCode } = await parseJson(req, orderSchema);
  return ok(await createOrderForPlan(user, planCode), { status: 201 });
});
