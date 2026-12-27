import type { NextRequest } from "next/server";
import { ok, parseJson, route } from "@/server/http";
import { requireSuperAdmin } from "@/server/auth/session";
import { requireFreshCode } from "@/server/services/two-factor.service";
import { teamUpdateSchema } from "@/lib/validation/admin";
import { removeTeamMember, updateTeamMember } from "@/server/services/admin-team.service";

/** PATCH /api/v1/admin/team/:id — { action: make_super | make_admin | disable | enable | reset_2fa }. SUPER_ADMIN only, with a fresh code, never on yourself. */
export const PATCH = route(async (req: NextRequest, ctx: RouteContext<"/api/v1/admin/team/[id]">) => {
  const actor = await requireSuperAdmin(req);
  const { id } = await ctx.params;
  const { action } = await parseJson(req, teamUpdateSchema);
  await requireFreshCode(req, actor);
  await updateTeamMember({ actorId: actor.id, userId: id, action });
  return ok({ id, action });
});

/** DELETE /api/v1/admin/team/:id — remove an admin login for good (what they did stays in the log). SUPER_ADMIN only, with a fresh code. */
export const DELETE = route(async (req: NextRequest, ctx: RouteContext<"/api/v1/admin/team/[id]">) => {
  const actor = await requireSuperAdmin(req);
  const { id } = await ctx.params;
  await requireFreshCode(req, actor);
  await removeTeamMember({ actorId: actor.id, userId: id });
  return ok({ id, removed: true });
});
