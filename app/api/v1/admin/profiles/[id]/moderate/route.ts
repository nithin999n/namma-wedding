import type { NextRequest } from "next/server";
import { z } from "zod";
import { ok, parseJson, route } from "@/server/http";
import { requireAdmin } from "@/server/auth/session";
import { moderateProfile } from "@/server/services/admin.service";

const moderateSchema = z.object({ action: z.enum(["HIDE", "BLOCK", "RESTORE"]) });

/**
 * POST /api/v1/admin/profiles/:id/moderate — { action: "HIDE" | "BLOCK" | "RESTORE" }. ADMIN only.
 * HIDE: out of search. BLOCK: hidden and the account blocked. RESTORE: back as it was (or "keep live":
 * dismiss the open reports on a live profile).
 */
export const POST = route(async (req: NextRequest, ctx: RouteContext<"/api/v1/admin/profiles/[id]/moderate">) => {
  const admin = await requireAdmin(req);
  const { id } = await ctx.params;
  const input = await parseJson(req, moderateSchema);
  return ok({ id, ...(await moderateProfile({ adminId: admin.id, profileId: id, action: input.action })) });
});
