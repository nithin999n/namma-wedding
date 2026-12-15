import type { NextRequest } from "next/server";
import { route } from "@/server/http";
import { requireAdmin } from "@/server/auth/session";
import { toCsv } from "@/lib/csv";
import { membershipFilterSchema, parseQuery } from "@/lib/validation/admin";
import { exportMembershipsForAdmin } from "@/server/services/payment.service";

const day = (d: Date) => new Intl.DateTimeFormat("en-IN", { dateStyle: "short", timeZone: "Asia/Kolkata" }).format(d);

/** GET /api/v1/admin/memberships/export?mstatus=running|ended — CSV download. ADMIN only. */
export const GET = route(async (req: NextRequest) => {
  await requireAdmin(req);
  const f = parseQuery(membershipFilterSchema, req.nextUrl.searchParams);
  const rows = await exportMembershipsForAdmin(f.mstatus);
  const csv = toCsv(
    ["Member", "Email", "Profile ID", "Plan", "Status", "Starts", "Ends", "Contacts used", "Contact limit"],
    rows.map((r) => [r.memberName, r.memberEmail, r.profileCode, r.planName, r.status, day(r.startsAt), day(r.endsAt), r.contactViewsUsed, r.contactViewLimit]),
  );
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="nammawedding-memberships-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "no-store",
    },
  });
});
