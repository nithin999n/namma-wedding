import type { NextRequest } from "next/server";
import { z } from "zod";
import { ok, parseJson, route } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { otpCodeSchema } from "@/lib/validation/auth";
import { verifyPhoneCode } from "@/server/services/phone.service";

/** POST /api/v1/me/phone/verify — { code } confirms the mobile number. */
export const POST = route(async (req: NextRequest) => {
  const auth = await requireUser(req);
  const { code } = await parseJson(req, z.object({ code: otpCodeSchema }));
  return ok(await verifyPhoneCode(auth, code));
});
