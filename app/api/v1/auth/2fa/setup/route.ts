import type { NextRequest } from "next/server";
import { ok, route } from "@/server/http";
import { requirePendingAdmin } from "@/server/auth/session";
import { beginSetup } from "@/server/services/two-factor.service";

/** POST /api/v1/auth/2fa/setup — an admin's first login (password already given): the QR code and the key to type in. */
export const POST = route(async (req: NextRequest) => {
  const res = ok(await beginSetup(await requirePendingAdmin(req)));
  res.headers.set("Cache-Control", "no-store");
  return res;
});
