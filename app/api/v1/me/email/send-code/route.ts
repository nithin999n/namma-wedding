import type { NextRequest } from "next/server";
import { getClientIp, ok, parseJson, route } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { emailChangeStartSchema } from "@/lib/validation/account";
import { startEmailChange } from "@/server/services/account.service";

/** POST /api/v1/me/email/send-code — `{ newEmail, password }`: emails a 6-digit code to the new address. */
export const POST = route(async (req: NextRequest) => {
  const user = await requireUser(req);
  const input = await parseJson(req, emailChangeStartSchema);
  return ok(await startEmailChange(user, input.newEmail, input.password, getClientIp(req)));
});
