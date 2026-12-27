import type { NextRequest } from "next/server";
import { ok, parseJson, route } from "@/server/http";
import { requirePendingAdmin } from "@/server/auth/session";
import { requestInfo } from "@/server/request-info";
import { totpCodeSchema } from "@/lib/validation/two-factor";
import { completeAdminLogin, finishSetup } from "@/server/services/two-factor.service";

/** POST /api/v1/auth/2fa/enable — { code }: the first code turns the authenticator on, logs in, and returns 10 backup codes (once). */
export const POST = route(async (req: NextRequest) => {
  const admin = await requirePendingAdmin(req);
  const { code } = await parseJson(req, totpCodeSchema);
  const info = requestInfo(req);
  const res = ok(await finishSetup(admin, code, info));
  res.headers.set("Cache-Control", "no-store");
  await completeAdminLogin(req, res, admin, info);
  return res;
});
