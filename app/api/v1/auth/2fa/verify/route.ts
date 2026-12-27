import type { NextRequest } from "next/server";
import { ok, parseJson, route } from "@/server/http";
import { requirePendingAdmin } from "@/server/auth/session";
import { requestInfo } from "@/server/request-info";
import { loginCodeSchema } from "@/lib/validation/two-factor";
import { backupCodesLeft, checkLoginCode, completeAdminLogin } from "@/server/services/two-factor.service";

/** POST /api/v1/auth/2fa/verify — { code }: the authenticator code or a backup code. Finishes an admin login. */
export const POST = route(async (req: NextRequest) => {
  const admin = await requirePendingAdmin(req);
  const { code } = await parseJson(req, loginCodeSchema);
  const info = requestInfo(req);
  const used = await checkLoginCode(admin, code, info);
  const res = ok({ loggedIn: true, backupCodesLeft: used === "BACKUP" ? await backupCodesLeft(admin.id) : null });
  res.headers.set("Cache-Control", "no-store");
  await completeAdminLogin(req, res, admin, info);
  return res;
});
