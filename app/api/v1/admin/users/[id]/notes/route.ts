import type { NextRequest } from "next/server";
import { ok, parseJson, route } from "@/server/http";
import { requireAdmin } from "@/server/auth/session";
import { adminNoteSchema } from "@/lib/validation/admin";
import { addMemberNote } from "@/server/services/admin-users.service";

/** POST /api/v1/admin/users/:id/notes — { body }: a private note about the member, for the team. ADMIN only. */
export const POST = route(async (req: NextRequest, ctx: RouteContext<"/api/v1/admin/users/[id]/notes">) => {
  const admin = await requireAdmin(req);
  const { id } = await ctx.params;
  const { body } = await parseJson(req, adminNoteSchema);
  await addMemberNote({ adminId: admin.id, userId: id, body });
  return ok({ id }, { status: 201 });
});
