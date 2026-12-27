import type { NextRequest } from "next/server";
import { ok, parseJson, route } from "@/server/http";
import { requireAdmin } from "@/server/auth/session";
import { adminNoteSchema } from "@/lib/validation/admin";
import { addMatchNote } from "@/server/services/admin-matches.service";

/** POST /api/v1/admin/matches/:id/notes — { body }: a private note about the match, for the team. ADMIN only. */
export const POST = route(async (req: NextRequest, ctx: RouteContext<"/api/v1/admin/matches/[id]/notes">) => {
  const admin = await requireAdmin(req);
  const { id } = await ctx.params;
  await addMatchNote({ adminId: admin.id, matchId: id, body: (await parseJson(req, adminNoteSchema)).body });
  return ok({ id }, { status: 201 });
});
