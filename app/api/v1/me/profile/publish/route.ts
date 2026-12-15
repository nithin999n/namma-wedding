import type { NextRequest } from "next/server";
import { z } from "zod";
import { ok, parseJson, route } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { publishMyProfile } from "@/server/services/profile.service";

const publishSchema = z.object({
  consent: z.boolean().default(false),
  /** Opt-in (unticked by default): a preview of the profile for visitors who are not logged in. */
  showInPreview: z.boolean().default(false),
  /** Opt-in: show the main photo clearly in that preview (otherwise it is blurred). */
  showPhotoToVisitors: z.boolean().default(false),
});

/**
 * POST /api/v1/me/profile/publish — put a complete profile live (no pre-approval).
 * Body: { consent: true, showInPreview?, showPhotoToVisitors? } — the member confirms the details are true and
 * agrees to the profile being shown to members; the public preview is a separate, optional choice.
 */
export const POST = route(async (req: NextRequest) => {
  const auth = await requireUser(req);
  const input = await parseJson(req, publishSchema);
  await publishMyProfile(auth.id, input.consent, { showInPreview: input.showInPreview, showPhotoToVisitors: input.showPhotoToVisitors });
  return ok({ status: "LIVE" });
});
