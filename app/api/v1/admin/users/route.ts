import type { NextRequest } from "next/server";
import { ok, route } from "@/server/http";
import { requireAdmin } from "@/server/auth/session";
import { parseQuery, userSearchSchema } from "@/lib/validation/admin";
import { searchUsers } from "@/server/services/admin-users.service";

/** GET /api/v1/admin/users?q=&status=&gender=&kind=&from=&to=&page= — search members by name, email, phone or profile ID. ADMIN only. */
export const GET = route(async (req: NextRequest) => {
  await requireAdmin(req);
  return ok(await searchUsers(parseQuery(userSearchSchema, req.nextUrl.searchParams)));
});
