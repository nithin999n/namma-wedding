import type { NextRequest } from "next/server";
import { getClientIp, ok, parseJson, route } from "@/server/http";
import { registerSchema } from "@/lib/validation/auth";
import { enforceRateLimits, RateRules } from "@/server/services/rate-limit.service";
import { register } from "@/server/services/auth.service";

/** POST /api/v1/auth/register — create account and email a verification OTP. */
export const POST = route(async (req: NextRequest) => {
  const input = await parseJson(req, registerSchema);
  const ip = getClientIp(req);
  await enforceRateLimits([
    [RateRules.registerIp, ip],
    [RateRules.otpSendEmail, input.email],
    [RateRules.otpSendIp, ip],
  ]);
  const result = await register(input);
  return ok({ email: result.email, message: "We have sent a 6-digit code to your email." }, { status: 201 });
});
