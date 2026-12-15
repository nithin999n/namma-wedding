import type { NextRequest } from "next/server";
import { ok, route } from "@/server/http";
import { requireAdmin } from "@/server/auth/session";
import { parseQuery, paymentFilterSchema } from "@/lib/validation/admin";
import { searchPaymentsForAdmin } from "@/server/services/payment.service";

/** GET /api/v1/admin/payments?from=&to=&status=&provider=&mode=real|test&page= — orders with a payment attempt. ADMIN only. */
export const GET = route(async (req: NextRequest) => {
  await requireAdmin(req);
  return ok(await searchPaymentsForAdmin(parseQuery(paymentFilterSchema, req.nextUrl.searchParams)));
});
