import type { NextRequest } from "next/server";
import { ok, route } from "@/server/http";
import { requireAdmin } from "@/server/auth/session";
import { listPaymentsForAdmin } from "@/server/services/payment.service";

/** GET /api/v1/admin/payments — recent orders with a payment attempt. ADMIN only. */
export const GET = route(async (req: NextRequest) => {
  await requireAdmin(req);
  return ok(await listPaymentsForAdmin());
});
