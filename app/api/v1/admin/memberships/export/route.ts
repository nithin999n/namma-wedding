import type { NextRequest } from "next/server";
import { route } from "@/server/http";
import { requireSuperAdmin } from "@/server/auth/session";
import { logAdminAction } from "@/server/services/admin-log.service";
import { requireFreshCode } from "@/server/services/two-factor.service";
import { toCsv } from "@/lib/csv";
import { membershipFilterSchema, parseQuery } from "@/lib/validation/admin";
import { exportMembershipsForAdmin } from "@/server/services/payment.service";

const day = (d: Date) => new Intl.DateTimeFormat("en-IN", { dateStyle: "short", timeZone: "Asia/Kolkata" }).format(d);

/** GET /api/v1/admin/memberships/export?mstatus=running|ended — CSV download. SUPER_ADMIN only, with a fresh authenticator code; logged. */
export const GET = route(async (req: NextRequest) => {
  const admin = await requireSuperAdmin(req);
  const f = parseQuery(membershipFilterSchema, req.nextUrl.searchParams);
  await requireFreshCode(req, admin);
  const rows = await exportMembershipsForAdmin(f.mstatus);
  await logAdminAction({ adminId: admin.id, action: "MEMBERSHIPS_EXPORT", detail: `${rows.length} membership(s)${req.nextUrl.search ? ` · ${req.nextUrl.search.slice(1)}` : ""}` });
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
