import type { NextRequest } from "next/server";
import { ok, parseJson, route } from "@/server/http";
import { clearSessionCookie, requireUser } from "@/server/auth/session";
import { deleteAccountSchema } from "@/lib/validation/account";
import { deleteMyAccount } from "@/server/services/account.service";

/** POST /api/v1/me/delete — `{ password, confirm: "DELETE" }`: deletes and anonymises the account, signs out. */
export const POST = route(async (req: NextRequest) => {
  const user = await requireUser(req);
  const { password } = await parseJson(req, deleteAccountSchema);
  await deleteMyAccount(user, password);
  const res = ok({ deleted: true });
  clearSessionCookie(res);
  return res;
});
