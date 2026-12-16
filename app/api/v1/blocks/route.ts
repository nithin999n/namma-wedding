import type { NextRequest } from "next/server";
import { z } from "zod";
import { ok, parseJson, route } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { profileCodeSchema } from "@/lib/validation/account";
import { blockMember, listBlocked } from "@/server/services/block.service";

/** GET /api/v1/blocks — members you blocked. */
export const GET = route(async (req: NextRequest) => {
  const user = await requireUser(req);
  return ok(await listBlocked(user.id));
});

/** POST /api/v1/blocks — block a member: you no longer see each other and no messages either way. */
export const POST = route(async (req: NextRequest) => {
  const user = await requireUser(req);
  const { profileCode } = await parseJson(req, z.object({ profileCode: profileCodeSchema }));
  return ok(await blockMember(user.id, profileCode));
});
