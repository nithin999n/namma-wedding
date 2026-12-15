import type { NextRequest } from "next/server";
import { z } from "zod";
import { ok, parseJson, route } from "@/server/http";
import { requireAdmin } from "@/server/auth/session";
import { moderateProfile } from "@/server/services/admin.service";

const moderateSchema = z.object({
  action: z.enum(["HIDE", "BLOCK", "RESTORE", "WARN", "RESOLVE"]),
  /** Optional note: included in the warning email, kept on the reports and in the action log. */
  note: z.string().trim().max(500).optional(),
});

/**
 * POST /api/v1/admin/profiles/:id/moderate — { action, note? }. ADMIN only. Every action is in the action log.
 * HIDE: out of search. BLOCK: hidden and the account blocked. RESTORE: back as it was (or "keep live":
 * dismiss the open reports on a live profile). WARN: email the member a warning. RESOLVE: close the open reports.
 */
export const POST = route(async (req: NextRequest, ctx: RouteContext<"/api/v1/admin/profiles/[id]/moderate">) => {
  const admin = await requireAdmin(req);
  const { id } = await ctx.params;
  const input = await parseJson(req, moderateSchema);
  return ok({ id, ...(await moderateProfile({ adminId: admin.id, profileId: id, action: input.action, note: input.note })) });
});
