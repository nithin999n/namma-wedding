import type { NextRequest } from "next/server";
import { ok, route } from "@/server/http";
import { parseShowcaseFilters } from "@/lib/validation/showcase";
import { browsePreviews } from "@/server/services/showcase.service";

/**
 * GET /api/v1/public/profiles?lookingFor=FEMALE|MALE&religion=&city=&page= — public previews (no login).
 * Only members who opted in; only first name, age, city, religion, occupation, profile ID and a photo reference.
 */
export const GET = route(async (req: NextRequest) => {
  const res = ok(await browsePreviews(parseShowcaseFilters(req.nextUrl.searchParams)));
  res.headers.set("X-Robots-Tag", "noindex");
  return res;
});
