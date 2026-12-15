import type { NextRequest } from "next/server";
import { ok, route } from "@/server/http";
import { requireAdmin } from "@/server/auth/session";
import { membershipFilterSchema, parseQuery } from "@/lib/validation/admin";
import { searchMembershipsForAdmin } from "@/server/services/payment.service";

/** GET /api/v1/admin/memberships?mstatus=running|ended&mpage= — memberships. ADMIN only. */
export const GET = route(async (req: NextRequest) => {
  await requireAdmin(req);
  const f = parseQuery(membershipFilterSchema, req.nextUrl.searchParams);
  return ok(await searchMembershipsForAdmin(f.mstatus, f.mpage));
});
