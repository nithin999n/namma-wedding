import type { NextRequest } from "next/server";
import { z } from "zod";
import { ok, parseJson, route } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { publishMyProfile } from "@/server/services/profile.service";

const publishSchema = z.object({ consent: z.boolean().default(false) });

/**
 * POST /api/v1/me/profile/publish — put a complete profile live (no pre-approval).
 * Body: { consent: true } — the member confirms the details are true and agrees to the profile being shown.
 */
export const POST = route(async (req: NextRequest) => {
  const auth = await requireUser(req);
  const input = await parseJson(req, publishSchema);
  await publishMyProfile(auth.id, input.consent);
  return ok({ status: "LIVE" });
});
