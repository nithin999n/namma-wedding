import type { NextRequest } from "next/server";
import { ok, parseJson, route } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { previewSettingsSchema } from "@/lib/validation/showcase";
import { getPreviewSettings, updatePreviewSettings } from "@/server/services/showcase.service";

/** GET /api/v1/me/profile/preview — the member's public preview settings. */
export const GET = route(async (req: NextRequest) => {
  const auth = await requireUser(req);
  return ok(await getPreviewSettings(auth.id));
});

/**
 * PATCH /api/v1/me/profile/preview — { showInPreview, showPhotoToVisitors }. Both are opt-in; turning the
 * preview off removes the profile from the public pages at once.
 */
export const PATCH = route(async (req: NextRequest) => {
  const auth = await requireUser(req);
  return ok(await updatePreviewSettings(auth.id, await parseJson(req, previewSettingsSchema)));
});
