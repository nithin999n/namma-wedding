import type { NextRequest } from "next/server";
import { route } from "@/server/http";
import { requireSuperAdmin } from "@/server/auth/session";
import { requireFreshCode } from "@/server/services/two-factor.service";
import { toCsv } from "@/lib/csv";
import { parseQuery, userSearchSchema } from "@/lib/validation/admin";
import { exportMembers, MEMBER_EXPORT_HEADER } from "@/server/services/admin-users.service";

/** GET /api/v1/admin/users/export?…same filters as the list… — CSV of full member data. SUPER_ADMIN only, with a fresh authenticator code; every download is logged. */
export const GET = route(async (req: NextRequest) => {
  const admin = await requireSuperAdmin(req);
  await requireFreshCode(req, admin);
  const rows = await exportMembers({ adminId: admin.id, filter: parseQuery(userSearchSchema, req.nextUrl.searchParams) });
  return new Response(toCsv(MEMBER_EXPORT_HEADER, rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="nammawedding-members-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "no-store",
    },
  });
});
