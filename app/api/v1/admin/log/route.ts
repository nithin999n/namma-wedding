import type { NextRequest } from "next/server";
import { z } from "zod";
import { ok, route } from "@/server/http";
import { requireAdmin } from "@/server/auth/session";
import { parseQuery } from "@/lib/validation/admin";
import { listAdminActions } from "@/server/services/admin-log.service";

const schema = z.object({
  page: z.coerce.number().int().min(1).max(10_000).catch(1).default(1),
  action: z.string().max(40).optional().catch(undefined),
  user: z.string().max(40).optional().catch(undefined),
});

/** GET /api/v1/admin/log?page=&action=&user= — who did what, when. ADMIN only. */
export const GET = route(async (req: NextRequest) => {
  await requireAdmin(req);
  const f = parseQuery(schema, req.nextUrl.searchParams);
  return ok(await listAdminActions({ page: f.page, action: f.action, targetUserId: f.user }));
});
