import type { NextRequest } from "next/server";
import { route } from "@/server/http";
import { requireSuperAdmin } from "@/server/auth/session";
import { logAdminAction } from "@/server/services/admin-log.service";
import { requireFreshCode } from "@/server/services/two-factor.service";
import { toCsv } from "@/lib/csv";
import { parseQuery, paymentFilterSchema } from "@/lib/validation/admin";
import { exportPaymentsForAdmin } from "@/server/services/payment.service";

const ist = (d: Date) => new Intl.DateTimeFormat("en-IN", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(d);

/** GET /api/v1/admin/payments/export?…same filters… — CSV download. SUPER_ADMIN only, with a fresh authenticator code; logged. */
export const GET = route(async (req: NextRequest) => {
  const admin = await requireSuperAdmin(req);
  const f = parseQuery(paymentFilterSchema, req.nextUrl.searchParams);
  await requireFreshCode(req, admin);
  const rows = await exportPaymentsForAdmin(f);
  await logAdminAction({ adminId: admin.id, action: "PAYMENTS_EXPORT", detail: `${rows.length} payment(s)${req.nextUrl.search ? ` · ${req.nextUrl.search.slice(1)}` : ""}` });
  const csv = toCsv(
    ["Date (IST)", "Order ID", "Member email", "Profile ID", "Plan", "Amount (INR)", "Order status", "Payment status", "Gateway", "Test (no money)", "Test price", "Gateway order ref", "Gateway payment / txn ID", "Gateway status", "Method", "Attempts"],
    rows.map((r) => [
      ist(r.createdAt), r.orderId, r.memberEmail, r.profileCode, r.planName, (r.amountPaise / 100).toFixed(2), r.orderStatus,
      r.paymentStatus, r.gatewayName, r.isTest ? "yes" : "no", r.testPrice ? "yes" : "no", r.providerOrderId, r.paymentId, r.gatewayStatus, r.paymentMethod, r.attempts,
    ]),
  );
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="nammawedding-payments-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "no-store",
    },
  });
});
