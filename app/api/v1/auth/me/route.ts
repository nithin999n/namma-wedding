import type { NextRequest } from "next/server";
import { AppError, ok, route } from "@/server/http";
import { ErrorCode } from "@/lib/api-types";
import { requireUser } from "@/server/auth/session";
import { getPublicUser } from "@/server/services/auth.service";

/** GET /api/v1/auth/me — the signed-in account. */
export const GET = route(async (req: NextRequest) => {
  const auth = await requireUser(req);
  const user = await getPublicUser(auth.id);
  if (!user) throw new AppError(ErrorCode.UNAUTHENTICATED, "Please log in to continue.", 401);
  const res = ok({ user });
  res.headers.set("Cache-Control", "private, no-store");
  return res;
});
