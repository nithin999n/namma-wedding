import type { NextRequest } from "next/server";
import { ok, route } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { parseSearchFilters } from "@/lib/validation/search";
import { getViewer, searchProfiles } from "@/server/services/search.service";

/** GET /api/v1/search?religion=&city=&education=&maritalStatus=&ageMin=&ageMax=&page= — approved profiles (free fields only). */
export const GET = route(async (req: NextRequest) => {
  const user = await requireUser(req);
  const viewer = await getViewer(user.id);
  return ok(await searchProfiles(viewer, parseSearchFilters(req.nextUrl.searchParams)));
});
