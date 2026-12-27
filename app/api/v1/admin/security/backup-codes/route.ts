import type { NextRequest } from "next/server";
import { ok, route } from "@/server/http";
import { requireAdmin } from "@/server/auth/session";
import { regenerateBackupCodes, requireFreshCode } from "@/server/services/two-factor.service";

/** POST /api/v1/admin/security/backup-codes — 10 new backup codes for yourself (the old ones stop working). Fresh code needed. */
export const POST = route(async (req: NextRequest) => {
  const admin = await requireAdmin(req);
  await requireFreshCode(req, admin);
  const res = ok(await regenerateBackupCodes(admin));
  res.headers.set("Cache-Control", "no-store");
  return res;
});
