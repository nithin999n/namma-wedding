import "server-only";
import { randomBytes } from "node:crypto";
import { cacheLife, cacheTag } from "next/cache";
import { db } from "@/server/db";
import { isProduction } from "@/server/env";
import { AppError } from "@/server/http";
import { ErrorCode } from "@/lib/api-types";
import type { AuthUser } from "@/server/auth/session";
import { PhotoFileError, processPhoto } from "@/server/photos/image";
import { getStorage } from "@/server/providers/storage";
import { adminLogCreate } from "@/server/services/admin-log.service";
import { notifyTeam } from "@/server/services/admin-notification.service";
import { getMyMatch, isEngaged, myMatchRow, removeStory, type MyMatch } from "@/server/services/match.service";
import { notifySafely } from "@/server/services/notification.service";
import { enforceRateLimits, RateRules } from "@/server/services/rate-limit.service";
import { revalidateShowcase, SHOWCASE_TAG } from "@/server/services/showcase.service";
import { deleteStoryFiles, storyFile } from "@/server/services/story-files";
import type { Prisma } from "@/generated/prisma/client";

/**
 * A couple's success story: one per match, written by either member. It becomes public only when BOTH members ticked
 * the separate consent box for exactly this text and photo AND an admin approved it. Either member can withdraw at
 * any time, which deletes the story and its photo.
 */

const notFound = (what = "Story") => new AppError(ErrorCode.NOT_FOUND, `${what} not found.`, 404);

async function savePhoto(file: Buffer): Promise<string> {
  let processed;
  try {
    processed = await processPhoto(file);
  } catch (err) {
    if (err instanceof PhotoFileError) throw new AppError(ErrorCode.UNSUPPORTED_MEDIA_TYPE, err.message, 415, { fields: { file: err.message } });
    throw err;
  }
  const id = randomBytes(16).toString("hex");
  const key = `stories/${id.slice(0, 2)}/${id}`;
  await getStorage().put(storyFile(key), processed.large, "image/webp");
  return key;
}

/** Tells the team once a story can be reviewed: both members agreed. */
async function tellIfReady(matchId: string): Promise<void> {
  const s = await db.successStory.findUnique({ where: { matchId }, select: { id: true, status: true, updatedAt: true, senderConsentAt: true, receiverConsentAt: true } });
  if (!s || s.status !== "PENDING" || !s.senderConsentAt || !s.receiverConsentAt) return;
  await notifyTeam({ type: "ADMIN_STORY", title: "A success story is ready to review", body: "Both members agreed to publish it.", link: `/admin/matches/${matchId}#story`, dedupeKey: `story:${s.id}:${s.updatedAt.getTime()}` });
}

/**
 * Write or change the story. Any change needs a new approval, and the other member's agreement again, because they
 * agreed to the old text and photo.
 */
export async function saveStory(user: AuthUser, matchId: string, input: { body: string; consent: boolean; photo: Buffer | null; removePhoto: boolean }): Promise<MyMatch> {
  const m = await myMatchRow(user.id, matchId);
  if (!isEngaged(m)) throw new AppError(ErrorCode.CONFLICT, "You can share your story once you have both confirmed that you are getting married.", 409);
  if (input.photo) await enforceRateLimits([[RateRules.photoUploadEmail, user.email]]);
  const newKey = input.photo ? await savePhoto(input.photo) : null;
  const old = m.story;
  const photoKey = newKey ?? (input.removePhoto ? null : (old?.photoKey ?? null));
  const now = new Date();
  const changed = !old || old.body !== input.body || old.photoKey !== photoKey;
  const consent = input.consent ? now : null;
  const mineField = m.iSent ? "senderConsentAt" : "receiverConsentAt";
  const theirField = m.iSent ? "receiverConsentAt" : "senderConsentAt";
  const review = { status: "PENDING" as const, rejectedReason: null, reviewedAt: null, reviewedById: null };
  const data = { [mineField]: consent, ...(changed ? { body: input.body, photoKey, submittedById: user.id, [theirField]: null, ...review } : {}) };
  try {
    await db.successStory.upsert({ where: { matchId }, create: { matchId, body: input.body, photoKey, submittedById: user.id, [mineField]: consent }, update: data });
  } catch (err) {
    await deleteStoryFiles(newKey);
    throw err;
  }
  if (old?.photoKey && old.photoKey !== photoKey) await deleteStoryFiles(old.photoKey);
  revalidateShowcase();
  if (changed) {
    await notifySafely(m.other.id, {
      type: "MATCH_UPDATE", title: `${m.me.profile?.firstName ?? "Your match"} ${old ? "changed" : "wrote"} your success story`, body: "Read it. It is published only if you agree too.",
      link: `/account/wedding/${matchId}`, dedupeKey: `story:${matchId}`,
    });
  }
  await tellIfReady(matchId);
  return getMyMatch(user.id, matchId);
}

/** Agree to publish the story exactly as `version` shows it (so nobody agrees to a text they have not seen). */
export async function consentToStory(userId: string, matchId: string, version: number): Promise<MyMatch> {
  const m = await myMatchRow(userId, matchId);
  if (!m.story) throw notFound();
  const field = m.iSent ? "senderConsentAt" : "receiverConsentAt";
  const { count } = await db.successStory.updateMany({ where: { id: m.story.id, updatedAt: new Date(version) }, data: { [field]: new Date() } });
  if (!count) throw new AppError(ErrorCode.CONFLICT, "The story was changed a moment ago. Please read it again first.", 409);
  revalidateShowcase();
  await tellIfReady(matchId);
  return getMyMatch(userId, matchId);
}

/** Withdraw: the story and its photo are deleted, and gone from the website at once. Works for either member. */
export async function withdrawStory(userId: string, matchId: string): Promise<MyMatch> {
  const m = await myMatchRow(userId, matchId);
  if (!(await removeStory(matchId))) throw notFound();
  await db.matchEvent.create({ data: { matchId, detail: `${m.me.profile?.firstName ?? "A member"} (${m.me.profile?.profileCode ?? "?"}) withdrew the success story` } });
  await notifySafely(m.other.id, { type: "MATCH_UPDATE", title: `${m.me.profile?.firstName ?? "Your match"} withdrew your success story`, body: "It was deleted and is no longer on the website.", link: `/account/wedding/${matchId}` });
  return getMyMatch(userId, matchId);
}

async function readFile(key: string | null | undefined): Promise<Buffer> {
  const data = key ? await getStorage().get(storyFile(key)) : null;
  if (!data) throw notFound("Photo");
  return data;
}

export async function readMyStoryPhoto(userId: string, matchId: string): Promise<Buffer> {
  return readFile((await myMatchRow(userId, matchId)).story?.photoKey);
}

export async function readStoryPhotoForAdmin(matchId: string): Promise<Buffer> {
  return readFile((await db.successStory.findUnique({ where: { matchId }, select: { photoKey: true } }))?.photoKey);
}

// ─── Review (admins) ─────────────────────────────────────────

export async function reviewStory(params: { adminId: string; matchId: string; decision: { action: "APPROVE" } | { action: "REJECT"; reason: string } }): Promise<void> {
  const s = await db.successStory.findUnique({
    where: { matchId: params.matchId },
    select: { id: true, status: true, senderConsentAt: true, receiverConsentAt: true, match: { select: { senderId: true, receiverId: true, endedAt: true, sender: { select: { profile: { select: { profileCode: true } } } }, receiver: { select: { profile: { select: { profileCode: true } } } } } } },
  });
  if (!s) throw notFound();
  const approve = params.decision.action === "APPROVE";
  if (approve && s.status === "APPROVED") throw new AppError(ErrorCode.CONFLICT, "This story is already published.", 409);
  const reason = params.decision.action === "REJECT" ? params.decision.reason : null;
  const label = `${s.match.sender.profile?.profileCode ?? "?"} & ${s.match.receiver.profile?.profileCode ?? "?"}`;
  await db.$transaction(async (tx) => {
    // Checked in the update itself: a member may withdraw or edit at this very moment.
    const { count } = await tx.successStory.updateMany({
      where: { id: s.id, ...(approve ? { senderConsentAt: { not: null }, receiverConsentAt: { not: null }, match: { endedAt: null } } : {}) },
      data: { status: approve ? "APPROVED" : "REJECTED", rejectedReason: reason, reviewedById: params.adminId, reviewedAt: new Date() },
    });
    if (!count) throw new AppError(ErrorCode.CONFLICT, "Both members have to agree before the story can be published.", 409);
  });
  await adminLogCreate({ adminId: params.adminId, action: approve ? "STORY_APPROVE" : "STORY_REJECT", targetLabel: label, detail: reason ? `Reason: ${reason}` : null });
  revalidateShowcase();
  for (const id of [s.match.senderId, s.match.receiverId]) {
    await notifySafely(id, {
      type: "MATCH_UPDATE", title: approve ? "Your success story is published" : "Your success story needs a change", body: approve ? "Thank you for sharing it. You can withdraw it at any time." : reason,
      link: `/account/wedding/${params.matchId}`,
    });
  }
}

// ─── Public ──────────────────────────────────────────────────

/** The one rule for what visitors may see. */
function publicWhere(): Prisma.SuccessStoryWhereInput {
  const member = { status: "ACTIVE" as const, role: "USER" as const, ...(isProduction() ? { isDemo: false } : {}) };
  return { status: "APPROVED", senderConsentAt: { not: null }, receiverConsentAt: { not: null }, match: { endedAt: null, status: { not: "NOT_PROCEEDING" }, sender: member, receiver: member } };
}

export interface PublicStory {
  id: string;
  names: string;
  place: string;
  initials: [string, string];
  body: string;
  /** For the photo URL; null without a photo. */
  photoVersion: number | null;
}

/** Published stories for the home page, newest first: first names, cities, the story and its photo. */
export async function publishedStories(): Promise<PublicStory[]> {
  "use cache";
  cacheTag(SHOWCASE_TAG);
  cacheLife("minutes");
  const who = { select: { profile: { select: { firstName: true, city: true } } } } as const;
  const rows = await db.successStory.findMany({
    where: publicWhere(),
    orderBy: { reviewedAt: "desc" },
    take: 6,
    select: { id: true, body: true, photoKey: true, updatedAt: true, match: { select: { sender: who, receiver: who } } },
  });
  return rows.flatMap((r) => {
    const a = r.match.sender.profile;
    const b = r.match.receiver.profile;
    if (!a || !b) return [];
    return [{
      id: r.id,
      names: `${a.firstName} & ${b.firstName}`,
      place: [...new Set([a.city, b.city].filter(Boolean))].join(" · "),
      initials: [a.firstName.slice(0, 1).toUpperCase(), b.firstName.slice(0, 1).toUpperCase()] as [string, string],
      body: r.body,
      photoVersion: r.photoKey ? r.updatedAt.getTime() : null,
    }];
  });
}

/** Checked on every request, so a withdrawn story's photo stops working at once. */
export async function readPublicStoryPhoto(storyId: string): Promise<Buffer> {
  const s = await db.successStory.findFirst({ where: { AND: [{ id: storyId }, publicWhere()] }, select: { photoKey: true } });
  return readFile(s?.photoKey);
}
