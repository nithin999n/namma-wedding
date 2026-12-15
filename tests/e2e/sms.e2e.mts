/**
 * Mobile number verification by SMS, with the mock provider (local only). The server must run with SMS switched on
 * and its output in a file, which this test reads to find the code the mock "sent":
 *
 *   SMS_ENABLED=true SMS_PROVIDER=mock npm run dev -- -p 3100 > sms-server.log
 *   (or, with a production build: SMS_ENABLED=true SMS_PROVIDER=mock ALLOW_MOCK_SMS=true npx next start -p 3100 > sms-server.log)
 *   BASE_URL=http://localhost:3100 SMS_LOG_FILE=sms-server.log npm run test:e2e:sms
 */
import "dotenv/config";
import { readFile } from "node:fs/promises";
import { db } from "../../src/server/db";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const LOG = process.env.SMS_LOG_FILE;
if (process.env.NODE_ENV === "production" || /nammawedding\.com/.test(BASE)) {
  console.error("Refusing to run against production.");
  process.exit(1);
}
if (!LOG) {
  console.error("Set SMS_LOG_FILE to the server's output file (see the comment at the top).");
  process.exit(1);
}

let failures = 0;
function check(label: string, cond: boolean, detail = "") {
  console.log(`${cond ? "PASS" : "FAIL"}  ${label}${detail ? `  — ${detail}` : ""}`);
  if (!cond) failures++;
}

const EMAIL = "test02@example.test";
const NEW_NUMBER = "+91 70000 00077";
const u = await db.user.findUniqueOrThrow({ where: { email: EMAIL }, select: { id: true, phone: true, profile: { select: { profileCode: true } } } });
const other = await db.user.findUniqueOrThrow({ where: { email: "test04@example.test" }, select: { phone: true } });

async function reset() {
  const orders = await db.order.findMany({ where: { userId: u.id, provider: "mock", providerOrderId: { startsWith: "e2e-sms-" } }, select: { id: true } });
  await db.subscription.deleteMany({ where: { orderId: { in: orders.map((o) => o.id) } } });
  await db.order.deleteMany({ where: { id: { in: orders.map((o) => o.id) } } });
  await db.user.update({ where: { id: u.id }, data: { phone: u.phone, phoneVerifiedAt: null } });
  await db.otp.deleteMany({ where: { userId: u.id, purpose: "PHONE_VERIFICATION" } });
  await db.rateLimit.deleteMany({ where: { OR: [{ key: { contains: "example.test" } }, { key: { contains: "198.51.100." } }] } });
}

async function call<T = unknown>(cookie: string, method: string, p: string, body?: unknown) {
  const res = await fetch(`${BASE}/api/v1${p}`, {
    method,
    headers: { cookie, ...(body !== undefined ? { "content-type": "application/json" } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const json = (await res.json()) as { data: T; error: { code: string; message: string; fields?: Record<string, string> } | null };
  return { status: res.status, ...json };
}

/** The last code the mock SMS provider printed for this number. */
async function lastCode(phone: string): Promise<string | null> {
  const text = await readFile(LOG!, "utf8");
  const blocks = text.split("──── [dev sms] ────").filter((b) => b.includes(`To: ${phone}`));
  return blocks.at(-1)?.match(/code is (\d{6})/)?.[1] ?? null;
}

await reset();
const login = await fetch(`${BASE}/api/v1/auth/login`, {
  method: "POST",
  headers: { "content-type": "application/json", "x-forwarded-for": "198.51.100.230" },
  body: JSON.stringify({ email: EMAIL, password: "TestUser123" }),
});
const cookie = login.headers.get("set-cookie")!.split(";")[0]!;

let me = await call<{ user: { needsPhoneVerification: boolean; phoneVerified: boolean } }>(cookie, "GET", "/auth/me");
check("SMS on: an unverified member is asked to verify", me.data.user.needsPhoneVerification === true);
const account = await fetch(`${BASE}/account`, { headers: { cookie }, redirect: "manual" });
const accountHtml = await account.text();
check("member pages send them to /account/verify-phone", account.status === 307 ? (account.headers.get("location") ?? "").includes("/account/verify-phone") : accountHtml.includes("/account/verify-phone"), String(account.status));
check("the verify page renders", (await fetch(`${BASE}/account/verify-phone`, { headers: { cookie } })).status === 200);
// A paid member (temporary test membership) who has not verified their number yet.
const plan = await db.plan.findFirstOrThrow({ where: { isActive: true } });
const order = await db.order.create({
  data: { userId: u.id, planId: plan.id, amountPaise: plan.pricePaise, status: "PAID", provider: "mock", providerOrderId: `e2e-sms-${Date.now()}`, isTest: true, planSnapshot: {}, paidAt: new Date() },
});
await db.subscription.create({
  data: { userId: u.id, planId: plan.id, orderId: order.id, startsAt: new Date(Date.now() - 60_000), endsAt: new Date(Date.now() + 86_400_000), contactViewLimit: plan.contactViewLimit },
});
let r = await call(cookie, "POST", `/interests`, { profileCode: "NW900001" });
check("paid, but number not verified: cannot send interests yet", r.status === 403 && r.error?.code === "PHONE_NOT_VERIFIED", `${r.status} ${r.error?.code}`);

r = await call(cookie, "POST", "/me/phone/send-code", { phone: other.phone });
check("another member's number: refused", r.status === 409 && r.error?.code === "PHONE_TAKEN");
r = await call(cookie, "POST", "/me/phone/send-code", {});
const code1 = await lastCode(u.phone!);
check("code sent by SMS to the saved number", r.status === 200 && code1 !== null, `${r.status} ${r.error?.message ?? ""}`);
r = await call(cookie, "POST", "/me/phone/send-code", {});
check("60-second wait before another code", r.status === 429 && r.error?.code === "OTP_COOLDOWN", String(r.status));
r = await call(cookie, "POST", "/me/phone/verify", { code: code1 === "000000" ? "111111" : "000000" });
check("wrong code: refused, tries counted", r.status === 400 && /attempt/.test(r.error?.message ?? ""), r.error?.message);

// Change the number: wait out the cooldown by clearing it in the database (same as waiting 60 s).
await db.otp.updateMany({ where: { userId: u.id, purpose: "PHONE_VERIFICATION" }, data: { createdAt: new Date(Date.now() - 61_000) } });
const changed = await call<{ phone: string }>(cookie, "POST", "/me/phone/send-code", { phone: "7000000077" });
const code2 = await lastCode(NEW_NUMBER);
check("change number: code goes to the new number", changed.status === 200 && code2 !== null && changed.data.phone.endsWith("0077"), JSON.stringify(changed.data));
check("the old code no longer works", (await call(cookie, "POST", "/me/phone/verify", { code: code1 })).status === 400);
const verified = await call<{ verified: boolean }>(cookie, "POST", "/me/phone/verify", { code: code2 });
const saved = await db.user.findUniqueOrThrow({ where: { id: u.id }, select: { phone: true, phoneVerifiedAt: true } });
check("correct code: number verified", verified.status === 200 && verified.data.verified && saved.phone === NEW_NUMBER && saved.phoneVerifiedAt !== null, JSON.stringify(saved));
me = await call(cookie, "GET", "/auth/me");
check("no longer asked to verify", me.data.user.needsPhoneVerification === false && me.data.user.phoneVerified === true);
check("member pages open normally", (await fetch(`${BASE}/account`, { headers: { cookie }, redirect: "manual" })).status === 200);
check("verifying again: refused", (await call(cookie, "POST", "/me/phone/send-code", {})).status === 409);

await reset();
await db.$disconnect();
console.log(failures ? `\n${failures} check(s) FAILED` : "\nAll SMS checks passed");
process.exit(failures ? 1 : 0);
