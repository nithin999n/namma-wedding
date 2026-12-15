import type { NextRequest } from "next/server";
import { ok, parseJson, route } from "@/server/http";
import { requireAdmin } from "@/server/auth/session";
import { planInputSchema } from "@/lib/validation/admin";
import { createPlan, listPlansForEditor } from "@/server/services/admin-plans.service";

/** GET /api/v1/admin/plans — every plan, active or not, with member counts. ADMIN only. */
export const GET = route(async (req: NextRequest) => {
  await requireAdmin(req);
  return ok(await listPlansForEditor());
});

/** POST /api/v1/admin/plans — create a plan. ADMIN only. */
export const POST = route(async (req: NextRequest) => {
  const admin = await requireAdmin(req);
  return ok(await createPlan(admin.id, await parseJson(req, planInputSchema)), { status: 201 });
});
