import type { NextRequest } from "next/server";
import { z } from "zod";
import { ok, parseJson, route } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { mobileSchema } from "@/lib/phone";
import { sendPhoneCode } from "@/server/services/phone.service";

const schema = z.object({ phone: mobileSchema.optional() });

/** POST /api/v1/me/phone/send-code — { phone? } SMS a 6-digit code (only when SMS_ENABLED=true). */
export const POST = route(async (req: NextRequest) => {
  const auth = await requireUser(req);
  const { phone } = await parseJson(req, schema);
  return ok(await sendPhoneCode(auth, phone));
});
