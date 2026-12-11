import type { NextRequest } from "next/server";
import { getClientIp, ok, parseJson, route } from "@/server/http";
import { emailOnlySchema } from "@/lib/validation/auth";
import { enforceRateLimits, RateRules } from "@/server/services/rate-limit.service";
import { forgotPassword } from "@/server/services/auth.service";

/** POST /api/v1/auth/forgot-password — email a reset OTP (same reply whether or not the email exists). */
export const POST = route(async (req: NextRequest) => {
  const { email } = await parseJson(req, emailOnlySchema);
  await enforceRateLimits([
    [RateRules.otpSendEmail, email],
    [RateRules.otpSendIp, getClientIp(req)],
  ]);
  await forgotPassword(email);
  return ok({ message: "If an account exists for this email, we have sent a 6-digit reset code." });
});
