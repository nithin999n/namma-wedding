import type { NextRequest } from "next/server";
import { ok, parseJson, route } from "@/server/http";
import { requireSuperAdmin } from "@/server/auth/session";
import { teamUpdateSchema } from "@/lib/validation/admin";
import { updateTeamMember } from "@/server/services/admin-team.service";

/** PATCH /api/v1/admin/team/:id — { action: make_super | make_admin | disable | enable }. SUPER_ADMIN only, never on yourself. */
export const PATCH = route(async (req: NextRequest, ctx: RouteContext<"/api/v1/admin/team/[id]">) => {
  const actor = await requireSuperAdmin(req);
  const { id } = await ctx.params;
  const { action } = await parseJson(req, teamUpdateSchema);
  await updateTeamMember({ actorId: actor.id, userId: id, action });
  return ok({ id, action });
});
