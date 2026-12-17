import { NextResponse, type NextRequest } from "next/server";
import { siteUrl } from "@/lib/site";
import { processGatewayReturn } from "@/server/services/payment.service";

/** A PayU / Paytm result post is a few kilobytes; anything far bigger is not from the gateway. */
const MAX_BODY = 64 * 1024;

const to = (path: string) => NextResponse.redirect(`${siteUrl()}${path}`, 303);

/**
 * POST /api/v1/payments/return/:provider — the gateway sends the member back here (PayU surl/furl, Paytm callbackUrl).
 * This is a cross-site form post from the gateway, so it carries no session cookie and needs none:
 * the service checks the gateway's hash / checksum and confirms with the gateway server to server
 * (PayU Verify Payment, Paytm Transaction Status), then we redirect (303, a
 * plain GET) to the member's order page, where their session applies again.
 */
export async function POST(req: NextRequest, ctx: RouteContext<"/api/v1/payments/return/[provider]">) {
  const { provider } = await ctx.params;
  let orderId: string | null = null;
  try {
    const raw = await req.text();
    if (raw.length > MAX_BODY) return to("/plans");
    orderId = await processGatewayReturn(provider, raw);
  } catch (err) {
    console.error(`[payments] ${provider} return failed:`, err instanceof Error ? err.message : err);
  }
  return to(orderId ? `/checkout/${orderId}` : "/account");
}

/** Someone opened the return URL directly (or pressed Back): nothing to process. */
export function GET() {
  return to("/account");
}
