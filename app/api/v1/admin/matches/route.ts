import type { NextRequest } from "next/server";
import { ok, route } from "@/server/http";
import { requireAdmin } from "@/server/auth/session";
import { matchFilterSchema } from "@/lib/match-rules";
import { parseQuery } from "@/lib/validation/admin";
import { searchMatches } from "@/server/services/admin-matches.service";

/** GET /api/v1/admin/matches?q=&status=&city=&religion=&from=&to=&story=review&page= — accepted interests, newest first. ADMIN only. */
export const GET = route(async (req: NextRequest) => {
  await requireAdmin(req);
  return ok(await searchMatches(parseQuery(matchFilterSchema, req.nextUrl.searchParams)));
});
