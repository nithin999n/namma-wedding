import type { NextRequest } from "next/server";
import { getClientIp, ok, parseJson, route } from "@/server/http";
import { emailOnlySchema } from "@/lib/validation/auth";
import { enforceRateLimits, RateRules } from "@/server/services/rate-limit.service";
import { resendVerification } from "@/server/services/auth.service";
import { OTP_RESEND_COOLDOWN_SECONDS } from "@/server/services/otp.service";

/** POST /api/v1/auth/resend-verification — send a new email verification OTP. */
export const POST = route(async (req: NextRequest) => {
  const { email } = await parseJson(req, emailOnlySchema);
  await enforceRateLimits([
    [RateRules.otpSendEmail, email],
    [RateRules.otpSendIp, getClientIp(req)],
  ]);
  await resendVerification(email);
  return ok({
    message: "If that account is awaiting verification, a new code is on its way.",
    cooldownSeconds: OTP_RESEND_COOLDOWN_SECONDS,
  });
});
