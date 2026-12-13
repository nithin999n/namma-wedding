import type { NextRequest } from "next/server";
import { ok, route } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { parseSearchFilters } from "@/lib/validation/search";
import { getViewer, recommendedMatches } from "@/server/services/search.service";

/** GET /api/v1/matches?page= — recommended matches from the member's partner preferences. */
export const GET = route(async (req: NextRequest) => {
  const user = await requireUser(req);
  const viewer = await getViewer(user.id);
  return ok(await recommendedMatches(viewer, parseSearchFilters(req.nextUrl.searchParams).page));
});
