import type { NextRequest } from "next/server";
import { ok, parseJson, route } from "@/server/http";
import { requireSuperAdmin } from "@/server/auth/session";
import { requireFreshCode } from "@/server/services/two-factor.service";
import { planInputSchema } from "@/lib/validation/admin";
import { createPlan, listPlansForEditor } from "@/server/services/admin-plans.service";

/** GET /api/v1/admin/plans — every plan, active or not, with member counts. SUPER_ADMIN only. */
export const GET = route(async (req: NextRequest) => {
  await requireSuperAdmin(req);
  return ok(await listPlansForEditor());
});

/** POST /api/v1/admin/plans — create a plan. SUPER_ADMIN only, with a fresh code. */
export const POST = route(async (req: NextRequest) => {
  const admin = await requireSuperAdmin(req);
  const input = await parseJson(req, planInputSchema);
  await requireFreshCode(req, admin);
  return ok(await createPlan(admin.id, input), { status: 201 });
});
