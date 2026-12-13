import type { NextRequest } from "next/server";
import { getClientIp, ok, parseJson, route } from "@/server/http";
import { registerSchema } from "@/lib/validation/auth";
import { register } from "@/server/services/auth.service";

/**
 * POST /api/v1/auth/register — create account and email a verification OTP.
 * Rate limits are applied inside the service, because a re-registration of an unverified email is not counted.
 */
export const POST = route(async (req: NextRequest) => {
  const input = await parseJson(req, registerSchema);
  const result = await register(input, getClientIp(req));
  return ok(result, { status: 201 });
});
