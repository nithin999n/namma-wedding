import type { NextRequest } from "next/server";
import { ok, route } from "@/server/http";
import { processWebhook } from "@/server/services/payment.service";

/** POST /api/v1/payments/webhook/:provider — gateway webhooks (signature checked by the provider). */
export const POST = route(async (req: NextRequest, ctx: RouteContext<"/api/v1/payments/webhook/[provider]">) => {
  const { provider } = await ctx.params;
  const rawBody = await req.text();
  return ok(await processWebhook(provider, rawBody, req.headers));
});
