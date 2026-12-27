/**
 * Shared helpers for the e2e suites that run against a local dev server with emails printed to its console:
 *
 *   SMTP_HOST= PAYMENT_PROVIDER=mock npx next dev -p 3100 > e2e-server.log 2>&1
 *   BASE_URL=http://localhost:3100 EMAIL_LOG_FILE=e2e-server.log npm run test:e2e:messages
 *
 * They change demo members' data (test13..test29@example.test) and create throwaway e2e-*@example.test accounts,
 * so they refuse to run against production.
 */
import "dotenv/config";
import { readFileSync } from "node:fs";
import { randomInt } from "node:crypto";
import bcrypt from "bcryptjs";
import { db } from "../../src/server/db";
import { removeTestAdmins } from "./test-admin.mjs";

export const BASE = process.env.BASE_URL ?? "http://localhost:3100";
if (process.env.NODE_ENV === "production" || /nammawedding\.com/.test(BASE)) {
  console.error("Refusing to run against production: these tests change members' data.");
  process.exit(1);
}
export { db };

let failures = 0;
export function check(label: string, cond: boolean, detail = ""): void {
  console.log(`${cond ? "PASS" : "FAIL"}  ${label}${detail && !cond ? `  — ${detail}` : ""}`);
  if (!cond) failures++;
}
export const section = (t: string) => console.log(`\n── ${t}`);
export async function finish(name: string): Promise<never> {
  console.log(failures ? `\n${failures} check(s) FAILED in ${name}` : `\nAll ${name} checks passed`);
  await removeTestAdmins();
  await db.$disconnect();
  process.exit(failures ? 1 : 0);
}

// ─── HTTP ────────────────────────────────────────────────────

let ip = 10;
export async function login(email: string, password = "TestUser123"): Promise<{ status: number; cookie: string | null; code: string | null }> {
  const res = await fetch(`${BASE}/api/v1/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": `198.51.100.${(ip++ % 200) + 20}` },
    body: JSON.stringify({ email, password }),
  });
  const json = (await res.json()) as { error: { code: string } | null };
  return { status: res.status, cookie: res.headers.get("set-cookie")?.split(";")[0] ?? null, code: json.error?.code ?? null };
}
export async function session(email: string, password?: string): Promise<string> {
  const r = await login(email, password);
  if (!r.cookie) throw new Error(`Could not log in as ${email} (${r.status} ${r.code})`);
  return r.cookie;
}
export { adminSession, fresh, makeAdmin } from "./test-admin.mjs";

export interface Res<T = unknown> {
  status: number;
  text: string;
  headers: Headers;
  json: { success: boolean; data: T; error: { code: string; message: string; fields?: Record<string, string> } | null };
}
export async function call<T = unknown>(cookie: string | null, method: string, p: string, body?: unknown, extra: Record<string, string> = {}): Promise<Res<T>> {
  const res = await fetch(`${BASE}/api/v1${p}`, {
    method,
    headers: { ...(cookie ? { cookie } : {}), ...(body !== undefined ? { "content-type": "application/json" } : {}), ...extra },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = {} as Res<T>["json"];
  try {
    json = JSON.parse(text);
  } catch {
    /* not JSON */
  }
  return { status: res.status, text, headers: res.headers, json };
}

// ─── Members ─────────────────────────────────────────────────

export interface Member {
  email: string;
  userId: string;
  profileId: string;
  profileCode: string;
  firstName: string;
}

export async function demo(email: string): Promise<Member> {
  const u = await db.user.findUnique({ where: { email }, select: { id: true, profile: { select: { id: true, profileCode: true, firstName: true } } } });
  if (!u?.profile) throw new Error(`Demo member ${email} is missing. Run npm run db:seed first.`);
  return { email, userId: u.id, profileId: u.profile.id, profileCode: u.profile.profileCode, firstName: u.profile.firstName };
}

/** A throwaway member with a live profile, created straight in the database (password TestUser123). */
export async function makeMember(tag: string, gender: "MALE" | "FEMALE"): Promise<Member> {
  const email = `e2e-${tag}-${Date.now()}@example.test`;
  const u = await db.user.create({
    data: {
      email,
      passwordHash: bcrypt.hashSync("TestUser123", 4),
      status: "ACTIVE",
      emailVerifiedAt: new Date(),
      isDemo: true,
      profile: {
        create: {
          profileCode: `NW97${randomInt(1000, 9999)}`,
          firstName: gender === "MALE" ? "Kiran" : "Kavya",
          lastName: "Testmember",
          gender,
          dateOfBirth: new Date(Date.UTC(1996, 4, 10)),
          city: "Hubballi-Dharwad",
          state: "Karnataka",
          religion: "Hindu",
          aboutMe: "A throwaway profile for automated tests. It is removed when the tests finish.",
          status: "LIVE",
          publishedAt: new Date(),
          consentAt: new Date(),
        },
      },
    },
    select: { id: true, profile: { select: { id: true, profileCode: true, firstName: true } } },
  });
  return { email, userId: u.id, profileId: u.profile!.id, profileCode: u.profile!.profileCode, firstName: u.profile!.firstName };
}

/** Removes throwaway members (and everything that cascades from them). */
export async function removeMembers(ids: string[]): Promise<void> {
  if (!ids.length) return;
  await db.report.deleteMany({ where: { OR: [{ reporterId: { in: ids } }, { reportedId: { in: ids } }] } });
  await clearPlans(ids);
  await db.user.deleteMany({ where: { id: { in: ids } } });
}

/** Memberships, orders and contact views of these members. */
export async function clearPlans(ids: string[]): Promise<void> {
  await db.contactView.deleteMany({ where: { OR: [{ viewerId: { in: ids } }, { viewedId: { in: ids } }] } });
  await db.subscription.deleteMany({ where: { userId: { in: ids } } });
  await db.payment.deleteMany({ where: { order: { userId: { in: ids } } } });
  await db.order.deleteMany({ where: { userId: { in: ids } } });
}

/** Interests, conversations, blocks, notifications, visits and reports between / of these members, and rate limits. */
export async function resetSocial(ids: string[]): Promise<void> {
  await db.report.deleteMany({ where: { OR: [{ reporterId: { in: ids } }, { reportedId: { in: ids } }] } });
  await db.interest.deleteMany({ where: { OR: [{ senderId: { in: ids } }, { receiverId: { in: ids } }] } });
  await db.conversation.deleteMany({ where: { OR: [{ userAId: { in: ids } }, { userBId: { in: ids } }] } });
  await db.userBlock.deleteMany({ where: { OR: [{ blockerId: { in: ids } }, { blockedId: { in: ids } }] } });
  await db.notification.deleteMany({ where: { userId: { in: ids } } });
  await db.profileVisit.deleteMany({ where: { OR: [{ viewerId: { in: ids } }, { viewedId: { in: ids } }] } });
  await db.profile.updateMany({ where: { userId: { in: ids } }, data: { pausedAt: null, status: "LIVE", hiddenReason: null } });
  await db.user.updateMany({
    where: { id: { in: ids } },
    data: {
      emailInterestReceived: true,
      emailInterestAccepted: true,
      emailNewMessage: true,
      emailProfileViewed: true,
      emailMembership: true,
      lastVisitEmailAt: null,
    },
  });
  await db.rateLimit.deleteMany({ where: { OR: [{ key: { contains: "example.test" } }, { key: { contains: "198.51.100." } }] } });
}

const DAY_MS = 86_400_000;

/** Gives a member a running plan directly in the database (a test order, no payment). */
export async function grantPlan(userId: string, planCode: string, opts: { startsAt?: Date; days?: number } = {}): Promise<string> {
  const plan = await db.plan.findUniqueOrThrow({ where: { code: planCode } });
  const startsAt = opts.startsAt ?? new Date(Date.now() - 60_000);
  const order = await db.order.create({
    data: {
      userId,
      planId: plan.id,
      amountPaise: plan.pricePaise,
      provider: "mock",
      providerOrderId: `e2e-${userId}-${Date.now()}-${randomInt(1e6)}`,
      isTest: true,
      status: "PAID",
      paidAt: new Date(),
      planSnapshot: { code: plan.code, name: plan.name, pricePaise: plan.pricePaise, durationDays: plan.durationDays, contactViewLimit: plan.contactViewLimit },
    },
  });
  const sub = await db.subscription.create({
    data: {
      userId,
      planId: plan.id,
      orderId: order.id,
      startsAt,
      endsAt: new Date(startsAt.getTime() + (opts.days ?? plan.durationDays) * DAY_MS),
      contactViewLimit: plan.contactViewLimit,
    },
  });
  return sub.id;
}

// ─── Emails printed by the dev server (SMTP_HOST empty) ──────

export interface LoggedEmail {
  to: string;
  subject: string;
  text: string;
}

/** Every email the dev server printed, oldest first. Needs EMAIL_LOG_FILE (the server's output). */
function allLoggedEmails(): LoggedEmail[] {
  const file = process.env.EMAIL_LOG_FILE;
  if (!file) throw new Error("Set EMAIL_LOG_FILE to the dev server's log (started with SMTP_HOST empty).");
  const log = readFileSync(file, "utf8");
  return log
    .split("──── [dev email] ────")
    .slice(1)
    .map((chunk) => {
      const to = /To: (.+)/.exec(chunk)?.[1]?.trim() ?? "";
      const subject = /Subject: (.+)/.exec(chunk)?.[1]?.trim() ?? "";
      const end = chunk.indexOf("─────────────────────");
      return { to, subject, text: end >= 0 ? chunk.slice(0, end) : chunk };
    });
}
// The log keeps emails from earlier runs: the suites only look at the ones sent after they started.
const baseline = process.env.EMAIL_LOG_FILE ? allLoggedEmails().length : 0;

/** Emails the dev server printed since this suite started, oldest first. */
export const loggedEmails = (): LoggedEmail[] => allLoggedEmails().slice(baseline);

export const emailsTo = (to: string, subject?: RegExp) =>
  loggedEmails().filter((e) => e.to.toLowerCase() === to.toLowerCase() && (!subject || subject.test(e.subject)));

/** The newest 6-digit code emailed to this address. */
export function lastCode(to: string): string | null {
  const mails = emailsTo(to);
  for (let i = mails.length - 1; i >= 0; i--) {
    const m = /\n(\d{6})\n/.exec(mails[i]!.text);
    if (m) return m[1]!;
  }
  return null;
}

/** Emails are sent without waiting; give the server a moment to print them. */
export const settle = (ms = 400) => new Promise((r) => setTimeout(r, ms));
