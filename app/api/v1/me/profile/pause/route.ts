import type { NextRequest } from "next/server";
import { ok, parseJson, route } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { pauseProfileSchema } from "@/lib/validation/account";
import { setProfilePaused } from "@/server/services/account.service";

/** POST /api/v1/me/profile/pause — `{ paused: true }` hides your live profile for a while; `false` shows it again. */
export const POST = route(async (req: NextRequest) => {
  const user = await requireUser(req);
  const { paused } = await parseJson(req, pauseProfileSchema);
  return ok(await setProfilePaused(user.id, paused));
});
