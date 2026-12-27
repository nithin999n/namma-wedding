import type { NextRequest } from "next/server";
import { route } from "@/server/http";
import { requireSuperAdmin } from "@/server/auth/session";
import { toCsv } from "@/lib/csv";
import { matchFilterSchema } from "@/lib/match-rules";
import { parseQuery } from "@/lib/validation/admin";
import { exportMatches, MATCH_EXPORT_HEADER } from "@/server/services/admin-matches.service";
import { logAdminAction } from "@/server/services/admin-log.service";
import { requireFreshCode } from "@/server/services/two-factor.service";

/** GET /api/v1/admin/matches/export — the filtered matches as CSV. SUPER_ADMIN only, with a fresh authenticator code; logged. */
export const GET = route(async (req: NextRequest) => {
  const admin = await requireSuperAdmin(req);
  const f = parseQuery(matchFilterSchema, req.nextUrl.searchParams);
  await requireFreshCode(req, admin);
  const rows = await exportMatches(f);
  await logAdminAction({ adminId: admin.id, action: "MATCHES_EXPORT", detail: `${rows.length} match(es)${req.nextUrl.search ? ` · ${req.nextUrl.search.slice(1)}` : ""}` });
  return new Response(toCsv(MATCH_EXPORT_HEADER, rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="nammawedding-matches-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "no-store",
    },
  });
});
