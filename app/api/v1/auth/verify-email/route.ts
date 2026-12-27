import type { NextRequest } from "next/server";
import { getClientIp, parseJson, route } from "@/server/http";
import { verifyEmailSchema } from "@/lib/validation/auth";
import { enforceRateLimits, RateRules } from "@/server/services/rate-limit.service";
import { verifyEmail } from "@/server/services/auth.service";
import { authResponse } from "@/server/auth/respond";
import { requestInfo } from "@/server/request-info";

/** POST /api/v1/auth/verify-email — confirm the OTP, activate the account and sign in. */
export const POST = route(async (req: NextRequest) => {
  const { email, code } = await parseJson(req, verifyEmailSchema);
  await enforceRateLimits([
    [RateRules.otpVerifyEmail, email],
    [RateRules.otpVerifyIp, getClientIp(req)],
  ]);
  return authResponse(req, await verifyEmail(email, code, requestInfo(req)));
});
