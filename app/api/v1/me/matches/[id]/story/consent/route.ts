import type { NextRequest } from "next/server";
import { z } from "zod";
import { ok, parseJson, route } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { consentToStory } from "@/server/services/story.service";

const schema = z.object({ consent: z.literal(true, "Tick the box to agree"), version: z.number().int().positive() });

/** POST /api/v1/me/matches/:id/story/consent — { consent: true, version }: agree to publish the story as you just read it. */
export const POST = route(async (req: NextRequest, ctx: RouteContext<"/api/v1/me/matches/[id]/story/consent">) => {
  const user = await requireUser(req);
  const { version } = await parseJson(req, schema);
  return ok(await consentToStory(user.id, (await ctx.params).id, version));
});
