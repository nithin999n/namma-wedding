import type { NextRequest } from "next/server";
import { getClientIp, parseJson, route } from "@/server/http";
import { loginSchema } from "@/lib/validation/auth";
import { enforceRateLimits, RateRules } from "@/server/services/rate-limit.service";
import { login } from "@/server/services/auth.service";
import { authResponse } from "@/server/auth/respond";
import { requestInfo } from "@/server/request-info";

/** POST /api/v1/auth/login — email + password. For admins the answer has `twoFactor`: the session only opens after /auth/2fa. */
export const POST = route(async (req: NextRequest) => {
  const input = await parseJson(req, loginSchema);
  await enforceRateLimits([
    [RateRules.loginEmail, input.email],
    [RateRules.loginIp, getClientIp(req)],
  ]);
  return authResponse(req, await login(input, requestInfo(req)));
});
