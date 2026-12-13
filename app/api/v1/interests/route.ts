import type { NextRequest } from "next/server";
import { z } from "zod";
import { ok, parseJson, route } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { listInterests, sendInterest } from "@/server/services/interest.service";

const sendSchema = z.object({
  profileCode: z.string().trim().min(3).max(12),
  message: z.string().trim().max(500, "Keep the message under 500 characters").optional().nullable(),
});

/** GET /api/v1/interests — interests received and sent. */
export const GET = route(async (req: NextRequest) => {
  const user = await requireUser(req);
  return ok(await listInterests(user.id));
});

/** POST /api/v1/interests — send an interest (paid members with an approved profile). */
export const POST = route(async (req: NextRequest) => {
  const user = await requireUser(req);
  const input = await parseJson(req, sendSchema);
  return ok(await sendInterest(user.id, input.profileCode, input.message ?? null), { status: 201 });
});
