import type { NextRequest } from "next/server";
import { ok, route } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { listVisitors } from "@/server/services/visitor.service";

/** GET /api/v1/me/visitors — who viewed my profile. Free members get the count only (`items: null`). */
export const GET = route(async (req: NextRequest) => {
  const user = await requireUser(req);
  return ok(await listVisitors(user.id));
});
