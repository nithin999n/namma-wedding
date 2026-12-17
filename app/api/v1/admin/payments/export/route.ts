import type { NextRequest } from "next/server";
import { route } from "@/server/http";
import { requireAdmin } from "@/server/auth/session";
import { toCsv } from "@/lib/csv";
import { parseQuery, paymentFilterSchema } from "@/lib/validation/admin";
import { exportPaymentsForAdmin } from "@/server/services/payment.service";

const ist = (d: Date) => new Intl.DateTimeFormat("en-IN", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(d);

/** GET /api/v1/admin/payments/export?…same filters… — CSV download. ADMIN only. */
export const GET = route(async (req: NextRequest) => {
  await requireAdmin(req);
  const f = parseQuery(paymentFilterSchema, req.nextUrl.searchParams);
  const rows = await exportPaymentsForAdmin(f);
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
