import type { NextRequest } from "next/server";
import { ok, route } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { getPhoneStatus } from "@/server/services/phone.service";

/** GET /api/v1/me/phone — whether SMS verification is on, the member's masked number and whether it is verified. */
export const GET = route(async (req: NextRequest) => {
  const auth = await requireUser(req);
  return ok(await getPhoneStatus(auth.id));
});
