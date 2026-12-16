import type { NextRequest } from "next/server";
import { ok, parseJson, route } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { emailSettingsSchema } from "@/lib/validation/account";
import { getEmailSettings, updateEmailSettings } from "@/server/services/notification.service";

/** GET /api/v1/me/settings/email — which emails the member gets. */
export const GET = route(async (req: NextRequest) => {
  const user = await requireUser(req);
  return ok(await getEmailSettings(user.id));
});

/** PATCH /api/v1/me/settings/email — turn email types on or off, e.g. `{ "emailNewMessage": false }`. */
export const PATCH = route(async (req: NextRequest) => {
  const user = await requireUser(req);
  const patch = await parseJson(req, emailSettingsSchema);
  return ok(await updateEmailSettings(user.id, patch));
});
