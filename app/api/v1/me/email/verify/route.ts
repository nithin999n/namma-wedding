import type { NextRequest } from "next/server";
import { getClientIp, ok, parseJson, route } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { emailChangeVerifySchema } from "@/lib/validation/account";
import { confirmEmailChange } from "@/server/services/account.service";

/** POST /api/v1/me/email/verify — `{ code }` from the new address: the email changes. */
export const POST = route(async (req: NextRequest) => {
  const user = await requireUser(req);
  const { code } = await parseJson(req, emailChangeVerifySchema);
  return ok(await confirmEmailChange(user, code, getClientIp(req)));
});
