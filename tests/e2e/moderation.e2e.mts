/**
 * End-to-end checks for "no pre-approval" (local only: it changes the demo members' data, then puts it back).
 *
 *   npm run dev                          # in another terminal (SMTP_HOST empty is fine)
 *   npm run test:e2e:moderation          # BASE_URL defaults to http://localhost:3000
 *
 * Covers: publish goes straight to LIVE, contact details blocked in profile text, a live profile must stay
 * complete, the age rule on publish, member reports with auto-hide after 3 different members, and the
 * admin's one-click hide / block / restore. Needs `npm run db:seed` (test01..test10@example.test) and the admin from .env.
 */
import "dotenv/config";
import { db } from "../../src/server/db";
import { adminSession, removeTestAdmins } from "./test-admin.mjs";
import { toFormValues } from "../../src/lib/profile-form-values";
import type { MyProfile } from "../../src/server/services/profile.service";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
if (process.env.NODE_ENV === "production" || /nammawedding\.com/.test(BASE)) {
  console.error("Refusing to run against production: this test changes the demo members' data.");
  process.exit(1);
}

let failures = 0;
function check(label: string, cond: boolean, detail = "") {
  console.log(`${cond ? "PASS" : "FAIL"}  ${label}${detail ? `  — ${detail}` : ""}`);
  if (!cond) failures++;
}
const section = (t: string) => console.log(`\n── ${t}`);

// The target is a woman (test05); the reporters are men who can see her; test03 is a woman who cannot.
const EMAILS = { target: "test05@example.test", r1: "test02@example.test", r2: "test04@example.test", r3: "test08@example.test", r4: "test10@example.test", woman: "test03@example.test" } as const;
type Who = keyof typeof EMAILS | "admin";

const users = await db.user.findMany({
  where: { email: { in: Object.values(EMAILS) } },
  select: { id: true, email: true, profile: { select: { id: true, profileCode: true, aboutMe: true, occupation: true, dateOfBirth: true } } },
});
const get = (email: string) => {
  const u = users.find((x) => x.email === email);
  if (!u?.profile) throw new Error(`Demo member ${email} is missing. Run npm run db:seed first.`);
  return { ...u.profile, userId: u.id };
};
const T = get(EMAILS.target);
const allIds = users.map((u) => u.id);

async function reset() {
  await db.report.deleteMany({ where: { OR: [{ reportedId: { in: allIds } }, { reporterId: { in: allIds } }] } });
  await db.profile.update({
    where: { id: T.id },
    data: { status: "LIVE", publishedAt: new Date(), hiddenReason: null, aboutMe: T.aboutMe, occupation: T.occupation, dateOfBirth: T.dateOfBirth, moderatedAt: null, moderatedById: null },
  });
  await db.user.update({ where: { id: T.userId }, data: { status: "ACTIVE", blockedReason: null } });
  await db.rateLimit.deleteMany({ where: { OR: [{ key: { contains: "example.test" } }, { key: { contains: "198.51.100." } }] } });
}

let ip = 60;
async function login(who: Who): Promise<{ status: number; cookie: string | null; code: string | null }> {
  const email = who === "admin" ? process.env.ADMIN_EMAIL : EMAILS[who];
  const password = who === "admin" ? process.env.ADMIN_PASSWORD : "TestUser123";
  const res = await fetch(`${BASE}/api/v1/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": `198.51.100.${ip++}` },
    body: JSON.stringify({ email, password }),
  });
  const json = (await res.json()) as { error: { code: string } | null };
  return { status: res.status, cookie: res.headers.get("set-cookie")?.split(";")[0] ?? null, code: json.error?.code ?? null };
}
async function session(who: Who): Promise<string> {
  const r = await login(who);
  if (!r.cookie) throw new Error(`Could not log in as ${who} (${r.status})`);
  return r.cookie;
}

interface Res<T = unknown> {
  status: number;
  text: string;
  json: { success: boolean; data: T; error: { code: string; message: string; fields?: Record<string, string> } | null };
}
async function call<T = unknown>(cookie: string | null, method: string, p: string, body?: unknown): Promise<Res<T>> {
  const res = await fetch(`${BASE}/api/v1${p}`, {
    method,
    headers: { ...(cookie ? { cookie } : {}), ...(body !== undefined ? { "content-type": "application/json" } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = {} as Res<T>["json"];
  try {
    json = JSON.parse(text);
  } catch {
    /* not JSON */
  }
  return { status: res.status, text, json };
}
const status = async () => (await db.profile.findUniqueOrThrow({ where: { id: T.id }, select: { status: true } })).status;
const seenBy = async (cookie: string) => (await call(cookie, "GET", `/profiles/${T.profileCode}`)).status;

// ─── Run ───────────────────────────────────────────────────

await reset();
const c = {
  target: await session("target"),
  r1: await session("r1"),
  r2: await session("r2"),
  r3: await session("r3"),
  r4: await session("r4"),
  woman: await session("woman"),
  admin: await adminSession(),
};
const myForm = async () => {
  const own = await call<{ profile: MyProfile }>(c.target, "GET", "/me/profile");
  return { ...toFormValues(own.json.data.profile), photoVisibility: undefined };
};

section("Publish: straight to LIVE, no review");
await db.profile.update({ where: { id: T.id }, data: { status: "DRAFT", publishedAt: null } });
check("a draft is not visible to others", (await seenBy(c.r1)) === 404);
let r: Res<{ status?: string }> = await call<{ status?: string }>(c.target, "POST", "/me/profile/publish", { consent: false });
check("publishing needs consent", r.status === 400 && r.json.error?.fields?.consent !== undefined, String(r.status));
await db.profile.update({ where: { id: T.id }, data: { dateOfBirth: new Date(Date.UTC(new Date().getUTCFullYear() - 17, 0, 1)) } });
r = await call(c.target, "POST", "/me/profile/publish", { consent: true });
check("under the legal age (17, woman): refused", r.status === 403 && /at least 18/.test(r.json.error?.message ?? ""), `${r.status} ${r.json.error?.message}`);
await db.profile.update({ where: { id: T.id }, data: { dateOfBirth: T.dateOfBirth } });
r = await call<{ status?: string }>(c.target, "POST", "/me/profile/publish", { consent: true });
const published = await db.profile.findUniqueOrThrow({ where: { id: T.id }, select: { status: true, publishedAt: true, consentAt: true } });
check("publish → LIVE at once", r.status === 200 && r.json.data.status === "LIVE" && published.status === "LIVE" && published.publishedAt !== null && published.consentAt !== null, JSON.stringify(published));
check("visible to a man straight away", (await seenBy(c.r1)) === 200);
check("never visible to a woman", (await seenBy(c.woman)) === 404);
const listed = await call<Array<{ profileCode: string; status: string }>>(c.admin, "GET", "/admin/profiles");
check("in the admin's new profiles list", listed.json.data.some((p) => p.profileCode === T.profileCode && p.status === "LIVE"));
check("members cannot open that list", (await call(c.r1, "GET", "/admin/profiles")).status === 403);

section("Saving: contact details blocked, stays live, stays complete");
const form = await myForm();
for (const [field, value, label] of [
  ["aboutMe", `${form.aboutMe} Call 98765 43210 after 6pm.`, "phone number in About me"],
  ["aboutMe", `${form.aboutMe} Mail me at ramya at gmail dot com.`, "spelled-out email in About me"],
  ["occupation", "Designer, see www.ramyadesigns.in", "website in occupation"],
] as const) {
  r = await call(c.target, "PATCH", "/me/profile", { ...form, [field]: value });
  check(`${label}: refused on that field`, r.status === 400 && /Please remove/.test(r.json.error?.fields?.[field] ?? ""), `${r.status} ${JSON.stringify(r.json.error?.fields)}`);
}
r = await call(c.target, "PATCH", "/me/profile", { ...form, partner: { ...form.partner, notes: "WhatsApp +91 98765-43210" } });
check("phone number in partner notes: refused", r.status === 400 && r.json.error?.fields?.["partner.notes"] !== undefined, JSON.stringify(r.json.error?.fields));
r = await call(c.target, "PATCH", "/me/profile", { ...form, aboutMe: `${form.aboutMe} I did my B.Com in 2015-2018 and work as an ASP.NET developer.` });
check("ordinary text (B.Com, years, ASP.NET) is accepted", r.status === 200, `${r.status} ${JSON.stringify(r.json.error)}`);
check("…and the profile stays live (no re-review)", (await status()) === "LIVE");
r = await call(c.target, "PATCH", "/me/profile", { ...form, aboutMe: "" });
check("a live profile cannot be saved incomplete", r.status === 400 && /must stay complete/.test(r.json.error?.message ?? ""), r.json.error?.message);
check("one profile per account (unique in the database)", (await db.profile.count({ where: { userId: T.userId } })) === 1);

section("Reports and auto-hide after 3 different members");
check("must be logged in", (await call(null, "POST", `/profiles/${T.profileCode}/report`, { reason: "FAKE_PROFILE" })).status === 401);
check("unknown reason refused", (await call(c.r1, "POST", `/profiles/${T.profileCode}/report`, { reason: "SPAM" })).status === 400);
r = await call(c.r1, "POST", `/profiles/${T.profileCode}/report`, { reason: "OTHER" });
check("'Something else' needs details", r.status === 400 && r.json.error?.fields?.details !== undefined);
check("cannot report a profile you cannot see", (await call(c.woman, "POST", `/profiles/${T.profileCode}/report`, { reason: "FAKE_PROFILE" })).status === 404);
r = await call(c.r1, "POST", `/profiles/${T.profileCode}/report`, { reason: "FAKE_PROFILE", details: "Photos look like a model's." });
check("member 1 reports", r.status === 201, String(r.status));
check("same member again: refused", (await call(c.r1, "POST", `/profiles/${T.profileCode}/report`, { reason: "ABUSIVE" })).status === 409);
r = await call(c.r2, "POST", `/profiles/${T.profileCode}/report`, { reason: "ALREADY_MARRIED" });
check("member 2 reports; still live", r.status === 201 && (await status()) === "LIVE");
r = await call(c.r3, "POST", `/profiles/${T.profileCode}/report`, { reason: "INAPPROPRIATE_PHOTO" });
const hidden = await db.profile.findUniqueOrThrow({ where: { id: T.id }, select: { status: true, hiddenReason: true } });
check("member 3 reports → hidden automatically", r.status === 201 && hidden.status === "HIDDEN" && /automatically/.test(hidden.hiddenReason ?? ""), JSON.stringify(hidden));
check("the response does not reveal the hide", !r.text.includes("HIDDEN") && !r.text.includes("autoHidden"));
check("hidden profile: not visible to members", (await seenBy(c.r4)) === 404);
const search = await call<{ items: Array<{ profileCode: string }>; total: number }>(c.r4, "GET", `/search?page=1&city=${encodeURIComponent("Hubballi-Dharwad")}`);
check("hidden profile: not in search", !search.text.includes(T.profileCode));
const queue = await call<Array<{ profile: { profileCode: string }; status: string; reporters: number; reports: unknown[] }>>(c.admin, "GET", "/admin/reports");
const entry = queue.json.data.find((x) => x.profile.profileCode === T.profileCode);
check("admin queue: hidden profile with 3 reporters", entry?.status === "HIDDEN" && entry.reporters === 3 && entry.reports.length === 3, JSON.stringify(entry));
check("admin queue: auto-hidden profiles come first", queue.json.data[0]?.status === "HIDDEN");
check("members cannot open the reports queue", (await call(c.r1, "GET", "/admin/reports")).status === 403);
r = await call(c.target, "POST", "/me/profile/publish", { consent: true });
check("owner cannot republish a hidden profile", r.status === 403, String(r.status));
r = await call(c.target, "PATCH", "/me/profile", form);
check("owner can still edit while hidden, and it stays hidden", r.status === 200 && (await status()) === "HIDDEN");

section("Admin: restore, hide, block, unblock");
const pid = T.id;
check("members cannot moderate", (await call(c.r1, "POST", `/admin/profiles/${pid}/moderate`, { action: "RESTORE" })).status === 403);
check("unknown action refused", (await call(c.admin, "POST", `/admin/profiles/${pid}/moderate`, { action: "DELETE" })).status === 400);
r = await call<{ status?: string }>(c.admin, "POST", `/admin/profiles/${pid}/moderate`, { action: "RESTORE" });
check("restore → live again", r.status === 200 && r.json.data.status === "LIVE" && (await seenBy(c.r4)) === 200);
check("…and its reports are dismissed", (await db.report.count({ where: { reportedId: T.userId, status: "DISMISSED" } })) === 3);
check("restoring a live profile with no reports: refused", (await call(c.admin, "POST", `/admin/profiles/${pid}/moderate`, { action: "RESTORE" })).status === 409);
await call(c.r4, "POST", `/profiles/${T.profileCode}/report`, { reason: "ABUSIVE" });
r = await call(c.admin, "POST", `/admin/profiles/${pid}/moderate`, { action: "RESTORE" });
check("'Keep live' on a reported live profile dismisses the report", r.status === 200 && (await status()) === "LIVE" && (await db.report.count({ where: { reportedId: T.userId, status: "OPEN" } })) === 0);
r = await call(c.admin, "POST", `/admin/profiles/${pid}/moderate`, { action: "HIDE" });
check("one-click hide", r.status === 200 && (await status()) === "HIDDEN" && (await seenBy(c.r1)) === 404);
check("hide twice: refused", (await call(c.admin, "POST", `/admin/profiles/${pid}/moderate`, { action: "HIDE" })).status === 409);
await call(c.admin, "POST", `/admin/profiles/${pid}/moderate`, { action: "RESTORE" });
r = await call(c.admin, "POST", `/admin/profiles/${pid}/moderate`, { action: "BLOCK" });
const blockedUser = await db.user.findUniqueOrThrow({ where: { id: T.userId }, select: { status: true } });
check("block → profile and account blocked", r.status === 200 && (await status()) === "BLOCKED" && blockedUser.status === "BLOCKED");
check("…the member's session stops working at once", (await call(c.target, "GET", "/me/profile")).status === 401);
const blockedLogin = await login("target");
check("…and they cannot log in", blockedLogin.status === 403 && blockedLogin.code === "ACCOUNT_BLOCKED", `${blockedLogin.status} ${blockedLogin.code}`);
r = await call<{ status?: string }>(c.admin, "POST", `/admin/profiles/${pid}/moderate`, { action: "RESTORE" });
check("unblock → live again and can log in", r.status === 200 && r.json.data.status === "LIVE" && (await login("target")).status === 200);
await db.profile.update({ where: { id: T.id }, data: { status: "DRAFT", publishedAt: null } });
check("hiding a draft: refused (it is not shown anyway)", (await call(c.admin, "POST", `/admin/profiles/${pid}/moderate`, { action: "HIDE" })).status === 409);
await db.profile.update({ where: { id: T.id }, data: { status: "LIVE", publishedAt: new Date() } });

await reset();
await removeTestAdmins();
await db.$disconnect();
console.log(failures ? `\n${failures} check(s) FAILED` : "\nAll moderation checks passed");
process.exit(failures ? 1 : 0);
