import type { NextRequest } from "next/server";
import { ok, parseJson, route } from "@/server/http";
import { requireSuperAdmin } from "@/server/auth/session";
import { requireFreshCode } from "@/server/services/two-factor.service";
import { teamAddSchema } from "@/lib/validation/admin";
import { addTeamMember, listTeam } from "@/server/services/admin-team.service";

/** GET /api/v1/admin/team — everyone with admin access. SUPER_ADMIN only. */
export const GET = route(async (req: NextRequest) => {
  await requireSuperAdmin(req);
  return ok({ items: await listTeam() });
});

/** POST /api/v1/admin/team — { email, password, role } create an admin login. SUPER_ADMIN only, with a fresh authenticator code. */
export const POST = route(async (req: NextRequest) => {
  const actor = await requireSuperAdmin(req);
  const input = await parseJson(req, teamAddSchema);
  await requireFreshCode(req, actor);
  return ok(await addTeamMember({ actorId: actor.id, ...input }), { status: 201 });
});
