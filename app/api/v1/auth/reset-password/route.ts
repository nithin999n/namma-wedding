import type { NextRequest } from "next/server";
import { getClientIp, ok, parseJson, route } from "@/server/http";
import { resetPasswordSchema } from "@/lib/validation/auth";
import { enforceRateLimits, RateRules } from "@/server/services/rate-limit.service";
import { resetPassword } from "@/server/services/auth.service";
import { clearSessionCookie } from "@/server/auth/session";

/** POST /api/v1/auth/reset-password — verify the reset OTP and set a new password. Signs out all devices. */
export const POST = route(async (req: NextRequest) => {
  const input = await parseJson(req, resetPasswordSchema);
  await enforceRateLimits([
    [RateRules.otpVerifyEmail, input.email],
    [RateRules.otpVerifyIp, getClientIp(req)],
  ]);
  await resetPassword(input);
  const res = ok({ message: "Your password has been changed. Please log in." });
  clearSessionCookie(res);
  return res;
});
