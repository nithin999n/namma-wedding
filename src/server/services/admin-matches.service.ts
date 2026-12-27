import "server-only";
import { db } from "@/server/db";
import { AppError } from "@/server/http";
import { ErrorCode } from "@/lib/api-types";
import { ageFrom } from "@/lib/profile-format";
import { MATCH_END_LABELS, MATCH_STATUS_LABELS, type MatchFilter, type MatchStatusName } from "@/lib/match-rules";
import { business } from "@/lib/site";
import { istDayStart } from "@/lib/time";
import { matchSummaryEmail } from "@/server/emails/notification-emails";
import { sendNotification } from "@/server/providers/email";
import { adminLogCreate, adminLogRow, logAdminAction } from "@/server/services/admin-log.service";
import { adminPhotoSelect } from "@/server/services/admin.service";
import { getUserDetail, plansFor, type AdminUserDetail, type PlanNow } from "@/server/services/admin-users.service";
import { revalidateShowcase } from "@/server/services/showcase.service";
import { getMyProfile, type MyProfile } from "@/server/services/profile.service";
import type { MatchEndReason, Prisma, StoryStatus } from "@/generated/prisma/client";

/** Matches in /admin. Chat messages are never read here: only whether a chat was started. */

export const MATCHES_PAGE_SIZE = 20;

export interface MatchMember {
  userId: string;
  name: string;
  age: number | null;
  city: string | null;
  religion: string | null;
  profileCode: string | null;
  photoId: string | null;
  plan: PlanNow | null;
  deleted: boolean;
}

export interface MatchRow {
  id: string;
  /** Who sent the interest. */
  sender: MatchMember;
  receiver: MatchMember;
  sentAt: string;
  acceptedAt: string;
  status: MatchStatusName;
  endedAt: string | null;
  endedReason: MatchEndReason | null;
  storyStatus: StoryStatus | null;
}

const memberSelect = {
  select: { id: true, status: true, profile: { select: { firstName: true, lastName: true, profileCode: true, dateOfBirth: true, city: true, religion: true, ...adminPhotoSelect } } },
} as const;
const rowSelect = {
  id: true, status: true, acceptedAt: true, endedAt: true, endedReason: true,
  interest: { select: { createdAt: true } }, sender: memberSelect, receiver: memberSelect, story: { select: { status: true } },
} satisfies Prisma.MemberMatchSelect;
type Row = Prisma.MemberMatchGetPayload<{ select: typeof rowSelect }>;

function toMember(u: Row["sender"], plans: Map<string, PlanNow>): MatchMember {
  const p = u.profile;
  const deleted = u.status === "DELETED";
  return {
    userId: u.id,
    name: p ? `${p.firstName} ${p.lastName}` : "—",
    age: p && !deleted ? ageFrom(p.dateOfBirth) : null,
    city: p?.city ?? null,
    religion: p?.religion ?? null,
    profileCode: p?.profileCode ?? null,
    photoId: p?.photos[0]?.id ?? null,
    plan: plans.get(u.id) ?? null,
    deleted,
  };
}

async function rows(where: Prisma.MemberMatchWhereInput, skip: number, take: number): Promise<MatchRow[]> {
  const list = await db.memberMatch.findMany({ where, orderBy: [{ acceptedAt: "desc" }, { id: "asc" }], skip, take, select: rowSelect });
  const plans = await plansFor([...new Set(list.flatMap((m) => [m.sender.id, m.receiver.id]))]);
  return list.map((m) => ({
    id: m.id,
    sender: toMember(m.sender, plans),
    receiver: toMember(m.receiver, plans),
    sentAt: m.interest.createdAt.toISOString(),
    acceptedAt: m.acceptedAt.toISOString(),
    status: m.status,
    endedAt: m.endedAt?.toISOString() ?? null,
    endedReason: m.endedReason,
    storyStatus: m.story?.status ?? null,
  }));
}

/** A story both members agreed to, waiting for a decision. */
const storyReady: Prisma.MemberMatchWhereInput = { endedAt: null, story: { status: "PENDING", senderConsentAt: { not: null }, receiverConsentAt: { not: null } } };

/** City, religion and the search match either of the two members. */
function matchesWhere(f: MatchFilter): Prisma.MemberMatchWhereInput {
  const either = (profile: Prisma.ProfileWhereInput): Prisma.MemberMatchWhereInput => ({ OR: [{ sender: { profile } }, { receiver: { profile } }] });
  const and: Prisma.MemberMatchWhereInput[] = [];
  if (f.status === "ENDED") and.push({ endedAt: { not: null } });
  else if (f.status) and.push({ status: f.status, endedAt: null });
  if (f.city) and.push(either({ city: { contains: f.city } }));
  if (f.religion) and.push(either({ religion: { contains: f.religion } }));
  if (f.from) and.push({ acceptedAt: { gte: istDayStart(f.from) } });
  if (f.to) and.push({ acceptedAt: { lt: new Date(istDayStart(f.to).getTime() + 86_400_000) } });
  if (f.story) and.push(storyReady);
  // Every word must fit one of the two: "Kavya Rao", "NW123456", or "Kavya Kiran" for the couple.
  for (const word of f.q?.split(/\s+/).slice(0, 5) ?? []) {
    and.push(either({ OR: [{ firstName: { contains: word } }, { lastName: { contains: word } }, { profileCode: { contains: word.toUpperCase() } }] }));
  }
  return { AND: and };
}

export async function searchMatches(f: MatchFilter): Promise<{ items: MatchRow[]; total: number; storiesToReview: number; page: number; pageCount: number }> {
  const where = matchesWhere(f);
  const [total, storiesToReview, items] = await Promise.all([
    db.memberMatch.count({ where }),
    db.memberMatch.count({ where: storyReady }),
    rows(where, (f.page - 1) * MATCHES_PAGE_SIZE, MATCHES_PAGE_SIZE),
  ]);
  return { items, total, storiesToReview, page: f.page, pageCount: Math.max(1, Math.ceil(total / MATCHES_PAGE_SIZE)) };
}

export const MATCH_EXPORT_HEADER = [
  "Interest sent by", "Their profile ID", "Age", "City", "Religion", "Plan",
  "Accepted by", "Their profile ID", "Age", "City", "Religion", "Plan",
  "Interest sent (IST)", "Accepted (IST)", "Status", "Ended",
];
const ist = (iso: string) => new Intl.DateTimeFormat("en-GB", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(new Date(iso)).replace(",", "");

export async function exportMatches(f: MatchFilter, cap = 20_000): Promise<Array<Array<string | number>>> {
  const cells = (m: MatchMember) => [m.name, m.profileCode ?? "", m.age ?? "", m.city ?? "", m.religion ?? "", m.plan?.running ? m.plan.name : "Free"];
  return (await rows(matchesWhere(f), 0, cap)).map((m) => [
    ...cells(m.sender), ...cells(m.receiver), ist(m.sentAt), ist(m.acceptedAt), MATCH_STATUS_LABELS[m.status], m.endedReason ? MATCH_END_LABELS[m.endedReason] : "",
  ]);
}

// ─── One match ───────────────────────────────────────────────

export interface MatchPerson {
  detail: AdminUserDetail;
  full: MyProfile | null;
  confirmedAt: string | null;
}

export interface MatchDetail {
  id: string;
  status: MatchStatusName;
  sentAt: string;
  acceptedAt: string;
  endedAt: string | null;
  endedReason: MatchEndReason | null;
  sender: MatchPerson;
  receiver: MatchPerson;
  /** When a chat was started. Never what was written. */
  chatStartedAt: string | null;
  events: Array<{ id: string; fromStatus: MatchStatusName | null; toStatus: MatchStatusName | null; detail: string | null; by: string | null; createdAt: string }>;
  notes: Array<{ id: string; body: string; adminEmail: string; createdAt: string }>;
  story: { body: string; status: StoryStatus; hasPhoto: boolean; photoVersion: number; rejectedReason: string | null; senderConsents: boolean; receiverConsents: boolean; createdAt: string } | null;
}

export async function getMatchDetail(id: string): Promise<MatchDetail | null> {
  const m = await db.memberMatch.findUnique({
    where: { id },
    include: {
      interest: { select: { createdAt: true } },
      events: { orderBy: { createdAt: "desc" }, take: 200 },
      notes: { orderBy: { createdAt: "desc" }, take: 100, select: { id: true, body: true, createdAt: true, admin: { select: { email: true, status: true } } } },
      story: true,
    },
  });
  if (!m) return null;
  const [userAId, userBId] = [m.senderId, m.receiverId].sort() as [string, string];
  const [senderDetail, receiverDetail, senderFull, receiverFull, chat] = await Promise.all([
    getUserDetail(m.senderId), getUserDetail(m.receiverId), getMyProfile(m.senderId), getMyProfile(m.receiverId),
    db.conversation.findUnique({ where: { userAId_userBId: { userAId, userBId } }, select: { createdAt: true, _count: { select: { messages: true } } } }),
  ]);
  if (!senderDetail || !receiverDetail) return null;
  const s = m.story;
  return {
    id: m.id,
    status: m.status,
    sentAt: m.interest.createdAt.toISOString(),
    acceptedAt: m.acceptedAt.toISOString(),
    endedAt: m.endedAt?.toISOString() ?? null,
    endedReason: m.endedReason,
    sender: { detail: senderDetail, full: senderFull, confirmedAt: m.senderConfirmedAt?.toISOString() ?? null },
    receiver: { detail: receiverDetail, full: receiverFull, confirmedAt: m.receiverConfirmedAt?.toISOString() ?? null },
    chatStartedAt: chat && chat._count.messages > 0 ? chat.createdAt.toISOString() : null,
    events: m.events.map((e) => ({ id: e.id, fromStatus: e.fromStatus, toStatus: e.toStatus, detail: e.detail, by: e.adminEmail, createdAt: e.createdAt.toISOString() })),
    notes: m.notes.map((n) => ({ id: n.id, body: n.body, adminEmail: n.admin.status === "DELETED" ? "Removed admin" : n.admin.email, createdAt: n.createdAt.toISOString() })),
    story: s && {
      body: s.body, status: s.status, hasPhoto: s.photoKey !== null, photoVersion: s.updatedAt.getTime(), rejectedReason: s.rejectedReason,
      senderConsents: s.senderConsentAt !== null, receiverConsents: s.receiverConsentAt !== null, createdAt: s.createdAt.toISOString(),
    },
  };
}

/** What the API sends for a match page: both full profiles and contact details, without the unrelated member-page parts. */
export function matchForApi(m: MatchDetail) {
  const person = ({ detail: d, full, confirmedAt }: MatchPerson) => ({
    id: d.id, name: d.name, profileCode: d.profileCode, email: d.email, phone: d.phone, status: d.status, plan: d.plan, photos: d.photos, lastLoginAt: d.lastLoginAt, confirmedAt, fullProfile: full,
  });
  return { ...m, sender: person(m.sender), receiver: person(m.receiver) };
}

const labelOf = (m: { sender: { profile: { profileCode: string } | null }; receiver: { profile: { profileCode: string } | null } }) =>
  `${m.sender.profile?.profileCode ?? "?"} & ${m.receiver.profile?.profileCode ?? "?"}`;

/** Opening a match shows two members' private details, so every opening is recorded. */
export const logMatchView = (adminId: string, m: MatchDetail) =>
  logAdminAction({ adminId, action: "MATCH_VIEW", targetLabel: `${m.sender.detail.profileCode ?? "?"} & ${m.receiver.detail.profileCode ?? "?"}` });

async function matchOrThrow(id: string) {
  const code = { select: { profile: { select: { profileCode: true } } } } as const;
  const m = await db.memberMatch.findUnique({ where: { id }, select: { id: true, status: true, sender: code, receiver: code } });
  if (!m) throw new AppError(ErrorCode.NOT_FOUND, "Match not found.", 404);
  return m;
}

export async function setMatchStatus(params: { admin: { id: string; email: string }; matchId: string; status: MatchStatusName; note?: string }): Promise<void> {
  const m = await matchOrThrow(params.matchId);
  if (m.status === params.status) throw new AppError(ErrorCode.CONFLICT, `The status is already ${MATCH_STATUS_LABELS[m.status]}.`, 409);
  await db.$transaction(async (tx) => {
    const { count } = await tx.memberMatch.updateMany({ where: { id: m.id, status: m.status }, data: { status: params.status } });
    if (!count) throw new AppError(ErrorCode.CONFLICT, "Someone else just changed the status. Please reload the page.", 409);
    await tx.matchEvent.create({ data: { matchId: m.id, fromStatus: m.status, toStatus: params.status, detail: params.note || null, adminId: params.admin.id, adminEmail: params.admin.email } });
    await tx.adminAction.create({
      data: { ...adminLogRow({ adminId: params.admin.id, action: "MATCH_STATUS", targetLabel: labelOf(m), detail: `${MATCH_STATUS_LABELS[m.status]} → ${MATCH_STATUS_LABELS[params.status]}` }), adminEmail: params.admin.email },
    });
  });
  revalidateShowcase(); // "Not proceeding" takes a published story down
}

export async function addMatchNote(params: { adminId: string; matchId: string; body: string }): Promise<void> {
  const m = await matchOrThrow(params.matchId);
  await db.$transaction([
    db.matchNote.create({ data: { matchId: m.id, adminId: params.adminId, body: params.body } }),
    adminLogCreate({ adminId: params.adminId, action: "MATCH_NOTE", targetLabel: labelOf(m) }),
  ]);
}

// ─── Dashboard and the daily email ───────────────────────────

export interface MatchStats {
  week: number;
  total: number;
  engaged: number;
  married: number;
}

export async function matchStats(now = new Date()): Promise<MatchStats> {
  const [week, total, engaged, married] = await Promise.all([
    db.memberMatch.count({ where: { acceptedAt: { gte: new Date(now.getTime() - 7 * 86_400_000) } } }),
    db.memberMatch.count(),
    db.memberMatch.count({ where: { status: "ENGAGED" } }),
    db.memberMatch.count({ where: { status: "MARRIED" } }),
  ]);
  return { week, total, engaged, married };
}

const SUMMARY_HOUR_IST = 9;
const istDay = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(d);
const istHour = (d: Date) => Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hour12: false, timeZone: "Asia/Kolkata" }).format(d)) % 24;

/**
 * One email a day (after 9 am IST) with the matches since the last one; none on days without a new match. The rows
 * are claimed first, so running it twice never sends the same match twice.
 */
export async function runMatchSummary(now = new Date(), opts: { anyHour?: boolean } = {}): Promise<{ matches: number }> {
  if (!opts.anyHour && istHour(now) < SUMMARY_HOUR_IST) return { matches: 0 };
  if (await db.memberMatch.count({ where: { summaryAt: { gte: istDayStart(istDay(now)) } } })) return { matches: 0 };
  const { count } = await db.memberMatch.updateMany({ where: { summaryAt: null }, data: { summaryAt: now } });
  if (!count) return { matches: 0 };
  const who = { select: { profile: { select: { firstName: true, profileCode: true } } } } as const;
  const list = await db.memberMatch.findMany({ where: { summaryAt: now }, orderBy: { acceptedAt: "asc" }, take: 50, select: { sender: who, receiver: who } });
  const name = (u: (typeof list)[number]["sender"]) => (u.profile ? `${u.profile.firstName} (${u.profile.profileCode})` : "A member");
  sendNotification(matchSummaryEmail({ to: business.supportEmail, name: "team", total: count, lines: list.map((m) => `${name(m.sender)} and ${name(m.receiver)}`) }));
  return { matches: count };
}
