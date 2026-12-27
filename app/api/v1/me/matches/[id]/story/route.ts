import type { NextRequest } from "next/server";
import { AppError, ok, route } from "@/server/http";
import { requireUser } from "@/server/auth/session";
import { ErrorCode } from "@/lib/api-types";
import { storyTextSchema } from "@/lib/match-rules";
import { MAX_PHOTO_BYTES, MAX_PHOTO_MB } from "@/lib/photo-rules";
import { saveStory, withdrawStory } from "@/server/services/story.service";

const MAX_BODY_BYTES = MAX_PHOTO_BYTES + 256 * 1024;
const tooLarge = () => new AppError(ErrorCode.VALIDATION_ERROR, `Photos can be up to ${MAX_PHOTO_MB} MB.`, 413, { fields: { file: `Up to ${MAX_PHOTO_MB} MB` } });

/**
 * POST /api/v1/me/matches/:id/story — multipart/form-data: `text`, `consent` ("yes" only if the member ticked the
 * box), an optional `file` (photo) and `removePhoto` ("yes"). Published only when both agreed and an admin approved.
 */
export const POST = route(async (req: NextRequest, ctx: RouteContext<"/api/v1/me/matches/[id]/story">) => {
  const user = await requireUser(req);
  if (Number(req.headers.get("content-length") ?? "0") > MAX_BODY_BYTES) throw tooLarge();
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    throw new AppError(ErrorCode.VALIDATION_ERROR, "Please write your story first.", 400, { fields: { text: "Required" } });
  }
  const text = storyTextSchema.safeParse(form.get("text"));
  if (!text.success) {
    const message = text.error.issues[0]?.message ?? "Please check your story.";
    throw new AppError(ErrorCode.VALIDATION_ERROR, message, 400, { fields: { text: message } });
  }
  const file = form.get("file");
  if (file instanceof File && file.size > MAX_PHOTO_BYTES) throw tooLarge();
  const photo = file instanceof File && file.size > 0 ? Buffer.from(await file.arrayBuffer()) : null;
  const { id } = await ctx.params;
  return ok(await saveStory(user, id, { body: text.data, consent: form.get("consent") === "yes", photo, removePhoto: form.get("removePhoto") === "yes" }));
});

/** DELETE — withdraw: the story and its photo are deleted, and off the website at once. Either member can do it. */
export const DELETE = route(async (req: NextRequest, ctx: RouteContext<"/api/v1/me/matches/[id]/story">) => {
  const user = await requireUser(req);
  return ok(await withdrawStory(user.id, (await ctx.params).id));
});
