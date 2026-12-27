/**
 * End-to-end checks for the public preview, the admin panel and mobile numbers (local only: it changes demo data,
 * then puts it back).
 *
 *   npm run build && npx next start -p 3100     # or npm run dev
 *   BASE_URL=http://localhost:3100 npm run test:e2e:showcase
 *
 * Needs `npm run db:seed` (test01..test30@example.test, two in three opted in to the preview) and the admin from .env.
 * Runs with SMS_ENABLED=false (the default); the SMS flow has its own test (tests/e2e/sms.e2e.mts).
 */
import "dotenv/config";
import sharp from "sharp";
import { db } from "../../src/server/db";
import { adminSession, fresh, removeTestAdmins } from "./test-admin.mjs";
import { toFormValues } from "../../src/lib/profile-form-values";
import type { MyProfile } from "../../src/server/services/profile.service";
import * as fx from "../fixtures";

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
const started = new Date();

// test01 (woman, preview on, clear photo), test02 (man, preview on, blurred), test03 (woman, preview OFF),
// test04 / test08 (men, reporters), test07 (woman, used for publish).
const EMAILS = { f1: "test01@example.test", m2: "test02@example.test", f3: "test03@example.test", m4: "test04@example.test", f7: "test07@example.test", m8: "test08@example.test" } as const;
type Who = keyof typeof EMAILS | "admin";
const NEW_EMAIL = "e2e-new-member@example.test";
const NEW_PHONE = "+91 70000 00042";

const users = await db.user.findMany({
  where: { email: { in: Object.values(EMAILS) } },
  select: { id: true, email: true, phone: true, profile: { select: { id: true, profileCode: true, lastName: true, showInPreview: true, showPhotoToVisitors: true, status: true } } },
});
const get = (who: keyof typeof EMAILS) => {
  const u = users.find((x) => x.email === EMAILS[who]);
  if (!u?.profile) throw new Error(`Demo member ${EMAILS[who]} is missing. Run npm run db:seed first.`);
  return { userId: u.id, phone: u.phone, ...u.profile };
};
const F1 = get("f1"), M2 = get("m2"), F3 = get("f3"), F7 = get("f7");
if (!F1.showInPreview || !M2.showInPreview || F3.showInPreview || !F1.showPhotoToVisitors || M2.showPhotoToVisitors) {
  throw new Error("Unexpected preview settings on the demo members. Run npm run db:seed (or the reset in TESTING.md).");
}
const ids = users.map((u) => u.id);

async function cleanup() {
  const extra = await db.user.findMany({ where: { OR: [{ email: NEW_EMAIL }, { email: { startsWith: "deleted-" }, phone: null, profile: { firstName: "Eetu" } }] }, select: { id: true } });
  await db.user.deleteMany({ where: { id: { in: extra.map((e) => e.id) } } });
  await db.photo.deleteMany({ where: { profileId: { in: [F1.id, M2.id, F3.id] } } });
  await db.report.deleteMany({ where: { OR: [{ reportedId: { in: ids } }, { reporterId: { in: ids } }] } });
  await db.plan.deleteMany({ where: { code: "E2E_TEST_PLAN" } });
  await db.adminAction.deleteMany({ where: { createdAt: { gte: started } } });
  for (const p of [F1, M2, F3, F7]) {
    await db.profile.update({ where: { id: p.id }, data: { status: "LIVE", hiddenReason: null, showInPreview: p.showInPreview, showPhotoToVisitors: p.showPhotoToVisitors } });
  }
  for (const u of users) await db.user.update({ where: { id: u.id }, data: { status: "ACTIVE", blockedReason: null, phone: u.phone, isDemo: true } });
  await db.rateLimit.deleteMany({ where: { OR: [{ key: { contains: "example.test" } }, { key: { contains: "198.51.100." } }] } });
}

let ip = 120;
async function login(who: Who | string, password?: string): Promise<{ status: number; cookie: string | null }> {
  const email = who === "admin" ? process.env.ADMIN_EMAIL : who in EMAILS ? EMAILS[who as keyof typeof EMAILS] : who;
  const res = await fetch(`${BASE}/api/v1/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": `198.51.100.${ip++}` },
    body: JSON.stringify({ email, password: who === "admin" ? process.env.ADMIN_PASSWORD : (password ?? "TestUser123") }),
  });
  return { status: res.status, cookie: res.headers.get("set-cookie")?.split(";")[0] ?? null };
}
async function session(who: Who): Promise<string> {
  const r = await login(who);
  if (!r.cookie) throw new Error(`Could not log in as ${who} (${r.status})`);
  return r.cookie;
}

interface Res<T = unknown> {
  status: number;
  text: string;
  headers: Headers;
  json: { success: boolean; data: T; error: { code: string; message: string; fields?: Record<string, string> } | null };
}
/** An API call: `p` is the path after /api/v1. */
function call<T = unknown>(cookie: string | null, method: string, p: string, body?: unknown, extra: Record<string, string> = {}): Promise<Res<T>> {
  return request<T>(cookie, method, `/api/v1${p}`, body, extra);
}
/** A page (or any other path), without following redirects. */
const page = (cookie: string | null, path: string) => request(cookie, "GET", path);

async function request<T = unknown>(cookie: string | null, method: string, path: string, body?: unknown, extra: Record<string, string> = {}): Promise<Res<T>> {
  const res = await fetch(`${BASE}${path}`, {
    method,
    redirect: "manual",
    headers: { ...(cookie ? { cookie } : {}), ...(body !== undefined ? { "content-type": "application/json" } : {}), ...extra },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = {} as Res<T>["json"];
  try {
    json = JSON.parse(text);
  } catch {
    /* HTML or CSV */
  }
  return { status: res.status, text, headers: res.headers, json };
}
async function upload(cookie: string, data: Buffer): Promise<string> {
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(data)], { type: "image/png" }), "photo.png");
  const res = await fetch(`${BASE}/api/v1/me/photos`, { method: "POST", headers: { cookie }, body: form });
  const json = (await res.json()) as { data: { photos: Array<{ id: string }> } };
  return json.data.photos.at(-1)!.id;
}

interface Preview { profileCode: string; gender: string; religion: string | null; city: string | null; photo: { kind: string; id?: string } }
const ALLOWED_KEYS = ["profileCode", "firstName", "age", "city", "religion", "occupation", "gender", "photo"].sort().join(",");

// ─── Run ───────────────────────────────────────────────────

await cleanup();
const c = { f1: await session("f1"), m2: await session("m2"), f3: await session("f3"), m4: await session("m4"), m8: await session("m8"), f7: await session("f7"), admin: await adminSession() };

section("A. Public preview: demo / test profiles");
const before = await call<{ total: number }>(null, "GET", "/public/profiles");
// All seeded members are demo profiles. A production server (next start) must show none of them; a dev server shows them.
const productionServer = before.json.data.total === 0;
console.log(`INFO  server runs in ${productionServer ? "production" : "development"} mode`);
if (productionServer) {
  check("production: demo / test profiles never shown", before.status === 200 && !(await page(null, "/browse")).text.includes("NW9000"));
}
// From here on, treat this test's six members as real members.
await db.user.updateMany({ where: { id: { in: ids } }, data: { isDemo: false } });
await call(c.admin, "POST", `/admin/profiles/${F1.id}/moderate`, { action: "HIDE" });
await call(c.admin, "POST", `/admin/profiles/${F1.id}/moderate`, { action: "RESTORE" }); // clears the cached lists

section("A. Public preview: who appears, and only which fields");
let list = await call<{ items: Preview[]; total: number }>(null, "GET", "/public/profiles");
check("visitors can list previews without logging in", list.status === 200 && list.json.data.total > 0, String(list.status));
check("only first name, age, city, religion, occupation, profile ID (+ photo ref)", list.json.data.items.every((p) => Object.keys(p).sort().join(",") === ALLOWED_KEYS), Object.keys(list.json.data.items[0] ?? {}).join(","));
check("no last name, email, phone or birth date in the response", !/lastName|email|phone|dateOfBirth|annualIncome|father/i.test(list.text) && !list.text.includes(F1.lastName));
check("noindex header on the API", list.headers.get("x-robots-tag") === "noindex");
list = await call(null, "GET", "/public/profiles?lookingFor=FEMALE&page=1");
const allCodes = async () => {
  const codes: string[] = [];
  for (let pg = 1; pg <= 10; pg++) {
    const r = await call<{ items: Preview[]; pageCount: number }>(null, "GET", `/public/profiles?page=${pg}`);
    codes.push(...r.json.data.items.map((x) => x.profileCode));
    if (pg >= r.json.data.pageCount) break;
  }
  return codes;
};
check("I am Male → brides only", list.json.data.items.length > 0 && list.json.data.items.every((p) => p.gender === "FEMALE"));
const hindu = await call<{ items: Preview[] }>(null, "GET", "/public/profiles?religion=Hindu");
check("religion filter", hindu.json.data.items.every((p) => p.religion === "Hindu"));
const city = list.json.data.items[0]?.city ?? "Mysuru";
const byCity = await call<{ items: Preview[] }>(null, "GET", `/public/profiles?city=${encodeURIComponent(city)}`);
check("city filter", byCity.json.data.items.length > 0 && byCity.json.data.items.every((p) => p.city === city), city);
const codes = await allCodes();
check("opted-out member (test03) never appears", !codes.includes(F3.profileCode));
check("opted-in member (test01) appears", codes.includes(F1.profileCode));
if (productionServer) {
  const mine = new Set([F1, M2, F7].map((p) => p.profileCode).concat(users.filter((u) => u.profile?.showInPreview).map((u) => u.profile!.profileCode)));
  check("production: still no other demo profile", codes.every((x) => mine.has(x)), codes.filter((x) => !mine.has(x)).join(","));
}
check("one preview: 404 for an opted-out member", (await call(null, "GET", `/public/profiles/${F3.profileCode}`)).status === 404);

section("A. Hidden / blocked / deleted / turned off → gone at once");
await call(c.admin, "POST", `/admin/profiles/${F1.id}/moderate`, { action: "HIDE" });
check("hidden by the team: not in the preview", (await call(null, "GET", `/public/profiles/${F1.profileCode}`)).status === 404 && !(await allCodes()).includes(F1.profileCode));
await call(c.admin, "POST", `/admin/profiles/${F1.id}/moderate`, { action: "RESTORE" });
check("restored: back in the preview", (await call(null, "GET", `/public/profiles/${F1.profileCode}`)).status === 200);
let r: Res<unknown> = await call(c.f1, "PATCH", "/me/profile/preview", { showInPreview: false, showPhotoToVisitors: false });
check("member turns the preview off", r.status === 200 && (await call(null, "GET", `/public/profiles/${F1.profileCode}`)).status === 404);
const home = await page(null, "/");
check("…and is not on the home page", home.status === 200 && !home.text.includes(F1.profileCode), String(home.status));
r = await call(c.f1, "PATCH", "/me/profile/preview", { showInPreview: true, showPhotoToVisitors: true });
check("turned back on", r.status === 200 && (await call(null, "GET", `/public/profiles/${F1.profileCode}`)).status === 200);
check("settings need a login", (await call(null, "PATCH", "/me/profile/preview", { showInPreview: true, showPhotoToVisitors: true })).status === 401);
check("settings are validated", (await call(c.f1, "PATCH", "/me/profile/preview", { showInPreview: "yes" })).status === 400);

section("A. Publish: the preview is a separate, unticked choice");
await db.profile.update({ where: { id: F7.id }, data: { status: "DRAFT", publishedAt: null, showInPreview: true } });
r = await call(c.f7, "POST", "/me/profile/publish", { consent: true });
let f7 = await db.profile.findUniqueOrThrow({ where: { id: F7.id }, select: { status: true, showInPreview: true } });
check("publishing without ticking it: no preview", r.status === 200 && f7.status === "LIVE" && !f7.showInPreview, JSON.stringify(f7));
await db.profile.update({ where: { id: F7.id }, data: { status: "DRAFT", publishedAt: null } });
r = await call(c.f7, "POST", "/me/profile/publish", { consent: true, showInPreview: true, showPhotoToVisitors: false });
f7 = await db.profile.findUniqueOrThrow({ where: { id: F7.id }, select: { status: true, showInPreview: true } });
check("ticking it: preview on", r.status === 200 && f7.showInPreview);

section("A. Visitor photos: blurred unless the member allowed it");
const f1Photo = await upload(c.f1, await fx.png());
const f1Second = await upload(c.f1, await fx.webp());
const m2Photo = await upload(c.m2, await fx.png());
const f3Photo = await upload(c.f3, await fx.png());
const one = await call<Preview>(null, "GET", `/public/profiles/${F1.profileCode}`);
check("card refers to the main photo, shown clearly", one.json.data.photo.kind === "CLEAR" && one.json.data.photo.id === f1Photo, JSON.stringify(one.json.data.photo));
let img = await fetch(`${BASE}/api/v1/public/photos/${f1Photo}`);
let meta = await sharp(Buffer.from(await img.arrayBuffer())).metadata();
check("clear photo: the 400px thumbnail", img.status === 200 && img.headers.get("x-photo-blurred") === "0" && meta.width === 400, `${img.status} ${meta.width}`);
img = await fetch(`${BASE}/api/v1/public/photos/${m2Photo}`);
meta = await sharp(Buffer.from(await img.arrayBuffer())).metadata();
check("not allowed: a 16px server-blurred image (the real photo is never sent)", img.status === 200 && img.headers.get("x-photo-blurred") === "1" && meta.width === 16, `${img.status} ${meta.width}`);
check("only the main photo is public", (await fetch(`${BASE}/api/v1/public/photos/${f1Second}`)).status === 404);
check("opted-out member's photo: 404", (await fetch(`${BASE}/api/v1/public/photos/${f3Photo}`)).status === 404);
await call(c.f1, "PATCH", "/me/photos/visibility", { visibility: "PAID_MEMBERS" });
img = await fetch(`${BASE}/api/v1/public/photos/${f1Photo}`);
check("photos for paid members only: always blurred for visitors", img.headers.get("x-photo-blurred") === "1");
await call(c.f1, "PATCH", "/me/photos/visibility", { visibility: "ALL_MEMBERS" });
check("logged-in members still follow member rules (same gender: 404)", (await fetch(`${BASE}/api/v1/photos/${f1Photo}/th`, { headers: { cookie: c.f3 } })).status === 404);

section("A. Pages");
const browse = await page(null, "/browse?lookingFor=FEMALE");
check("/browse renders for visitors", browse.status === 200 && browse.text.includes(F1.profileCode) && !browse.text.includes(F1.lastName), String(browse.status));
check("/browse may be indexed", !/<meta name="robots" content="[^"]*noindex/.test(browse.text));
const pv = await page(null, `/browse/${F1.profileCode}?religion=Hindu&city=Mysuru`);
check("preview page: noindex", pv.status === 200 && /<meta name="robots" content="noindex/.test(pv.text), String(pv.status));
check("preview page: 'Register free' keeps the choices", pv.text.includes("Register free to see full profile") && /\/register\?lookingFor=FEMALE&amp;religion=Hindu&amp;city=Mysuru/.test(pv.text));
check("preview page: no last name", !pv.text.includes(F1.lastName));
// Streamed pages (partial prerendering) keep HTTP 200 and render Next's not-found page instead.
const optedOut = await page(null, `/browse/${F3.profileCode}`);
const f3Name = (await db.profile.findUniqueOrThrow({ where: { id: F3.id }, select: { firstName: true } })).firstName;
check(
  "preview of an opted-out member: not found, nothing shown",
  (optedOut.status === 404 || optedOut.text.includes("NEXT_HTTP_ERROR_FALLBACK;404")) && /noindex/.test(optedOut.text) && !optedOut.text.includes(`>${f3Name}<`),
  String(optedOut.status),
);
const asMember = await page(c.m2, "/browse?religion=Hindu&city=Mysuru");
check("logged-in member is sent to member search with the same filters", asMember.status === 307 && (asMember.headers.get("location") ?? "").endsWith("/search?religion=Hindu&city=Mysuru"), `${asMember.status} ${asMember.headers.get("location")}`);
check("…and from a preview to the full profile page", ((await page(c.m2, `/browse/${F1.profileCode}`)).headers.get("location") ?? "").endsWith(`/profile/${F1.profileCode}`));
check("sitemap lists /browse, never a preview", (await page(null, "/sitemap.xml")).text.includes("/browse<") && !(await page(null, "/sitemap.xml")).text.includes("/browse/NW"));

section("C. Mobile number at registration");
const reg = (body: Record<string, unknown>) =>
  call(null, "POST", "/auth/register", { firstName: "Eetu", lastName: "Test", email: NEW_EMAIL, password: "TestUser123", gender: "MALE", dateOfBirth: "1995-04-02", profileCreatedFor: "SELF", ...body }, { "x-forwarded-for": "198.51.100.250" });
r = await reg({});
check("phone is required", r.status === 400 && r.json.error?.fields?.phone !== undefined, JSON.stringify(r.json.error?.fields));
r = await reg({ phone: "12345" });
check("10-digit Indian mobile only", r.status === 400 && r.json.error?.fields?.phone !== undefined);
r = await reg({ phone: F1.phone });
check("one account per number", r.status === 409 && r.json.error?.code === "PHONE_TAKEN", `${r.status} ${r.json.error?.code}`);
r = await reg({ phone: "070000-00042" });
const created = await db.user.findUnique({ where: { email: NEW_EMAIL }, select: { id: true, phone: true, phoneVerifiedAt: true } });
check("saved in one format, not verified (SMS is off)", r.status === 201 && created?.phone === NEW_PHONE && created.phoneVerifiedAt === null, JSON.stringify(created));
r = await reg({ phone: NEW_PHONE });
check("re-registering an unverified email may keep its own number", r.status === 201, String(r.status));
const phoneStatus = await call<{ smsEnabled: boolean }>(c.f1, "GET", "/me/phone");
check("SMS verification is off: status says so", phoneStatus.json.data.smsEnabled === false);
check("…sending a code is refused", (await call(c.f1, "POST", "/me/phone/send-code", {})).status === 409);
check("…and members are not sent to /account/verify-phone", (await page(c.f1, "/account")).status === 200);
const form = { ...toFormValues((await call<{ profile: MyProfile }>(c.f1, "GET", "/me/profile")).json.data.profile), photoVisibility: undefined };
r = await call(c.f1, "PATCH", "/me/profile", { ...form, phone: M2.phone });
check("profile edit: another member's number refused", r.status === 409 && r.json.error?.fields?.phone !== undefined, String(r.status));
r = await call(c.f1, "PATCH", "/me/profile", { ...form, phone: "9845012345" });
const f1Phone = await db.user.findUniqueOrThrow({ where: { id: F1.userId }, select: { phone: true } });
check("profile edit: a new number is saved (and must be verified again later)", r.status === 200 && f1Phone.phone === "+91 98450 12345");
check("phone never in the public preview", !(await call(null, "GET", `/public/profiles/${F1.profileCode}`)).text.includes("98450"));
const full = await call(c.m2, "GET", `/profiles/${F1.profileCode}`);
check("free member's profile view has no phone", !full.text.includes("98450"));

section("B. Admin: members");
check("members cannot open admin APIs", (await call(c.m2, "GET", "/admin/users")).status === 403 && (await call(null, "GET", "/admin/users")).status === 401);
type Found = { items: Array<{ id: string; profileCode: string | null; email: string }>; total: number };
let found = await call<Found>(c.admin, "GET", `/admin/users?q=${F1.profileCode}`);
check("search by profile ID", found.json.data.items.length === 1 && found.json.data.items[0]?.profileCode === F1.profileCode);
found = await call<Found>(c.admin, "GET", `/admin/users?q=${encodeURIComponent("98450 12345")}`);
check("search by phone", found.json.data.items[0]?.profileCode === F1.profileCode, JSON.stringify(found.json.data.items.map((x) => x.profileCode)));
found = await call<Found>(c.admin, "GET", `/admin/users?q=${encodeURIComponent("test02@")}`);
check("search by email", found.json.data.items.some((x) => x.email === EMAILS.m2));
found = await call<Found>(c.admin, "GET", `/admin/users?q=Eetu&status=PENDING_VERIFICATION`);
check("search by name + status", found.json.data.items.length === 1 && found.json.data.items[0]?.email === NEW_EMAIL);
const newId = found.json.data.items[0]!.id;
const detail = await call<{ email: string; phone: string; reportsAgainst: unknown[] }>(c.admin, "GET", `/admin/users/${F1.userId}`);
check("member detail", detail.status === 200 && detail.json.data.email === EMAILS.f1 && Array.isArray(detail.json.data.reportsAgainst));
check("admin pages render", (await page(c.admin, "/admin/users?q=NW900001")).status === 200 && (await page(c.admin, `/admin/users/${F1.userId}`)).status === 200);
check("resend verification: only for unverified emails", (await call(c.admin, "POST", `/admin/users/${F1.userId}/resend-verification`, {})).status === 409);
// Registering just sent a code: wait out the 60-second resend gap (as if a minute had passed).
await db.otp.updateMany({ where: { userId: newId }, data: { createdAt: new Date(Date.now() - 61_000) } });
r = await call(c.admin, "POST", `/admin/users/${newId}/resend-verification`, {});
check("resend verification to the new member", r.status === 200, `${r.status} ${r.json.error?.code ?? ""}`);
const resetLimits = await call<{ cleared: number }>(c.admin, "POST", `/admin/users/${F1.userId}/reset-limits`, {});
check("reset rate limits", resetLimits.status === 200 && typeof resetLimits.json.data.cleared === "number");

section("B. Admin: reports queue — warn, mark resolved");
await call(c.m2, "POST", `/profiles/${F1.profileCode}/report`, { reason: "FAKE_PROFILE" });
r = await call(c.admin, "POST", `/admin/profiles/${F1.id}/moderate`, { action: "WARN", note: "Please use your own photos." });
const warned = await db.report.findFirst({ where: { reportedId: F1.userId }, select: { status: true, adminNote: true } });
check("warn: report resolved with the note, profile stays live", r.status === 200 && warned?.status === "RESOLVED" && /warned/i.test(warned.adminNote ?? "") && (await db.profile.findUniqueOrThrow({ where: { id: F1.id } })).status === "LIVE", JSON.stringify(warned));
check("mark resolved with nothing open: refused", (await call(c.admin, "POST", `/admin/profiles/${F1.id}/moderate`, { action: "RESOLVE" })).status === 409);
await call(c.m4, "POST", `/profiles/${F1.profileCode}/report`, { reason: "ABUSIVE" });
r = await call(c.admin, "POST", `/admin/profiles/${F1.id}/moderate`, { action: "RESOLVE" });
check("mark resolved", r.status === 200 && (await db.report.count({ where: { reportedId: F1.userId, status: "OPEN" } })) === 0);
check("moderation page renders", (await page(c.admin, "/admin/moderation")).status === 200);

section("B. Admin: soft delete");
check("deleting asks for a fresh code", (await call(c.admin, "POST", `/admin/users/${newId}/delete`, {})).json.error?.code === "FRESH_CODE_REQUIRED");
r = await call(c.admin, "POST", `/admin/users/${newId}/delete`, { reason: "Asked by member" }, await fresh(c.admin));
const del = await db.user.findUniqueOrThrow({ where: { id: newId }, select: { status: true, email: true, phone: true, deletedAt: true } });
check("deleted: status, email and phone released, date kept", r.status === 200 && del.status === "DELETED" && del.email.startsWith("deleted-") && del.phone === null && del.deletedAt !== null, JSON.stringify(del));
check("deleting twice: refused", (await call(c.admin, "POST", `/admin/users/${newId}/delete`, {}, await fresh(c.admin))).status === 409);
check("the old email and number can register again", (await reg({ phone: NEW_PHONE })).status === 201);
check("deleted accounts are not listed by default", !(await call<Found>(c.admin, "GET", "/admin/users?q=Eetu")).json.data.items.some((x) => x.id === newId));

section("B. Admin: plans editor (no fake discounts)");
const planBody = { code: "e2e_test_plan", name: "E2E Test Plan", description: "", priceRupees: 1499, durationDays: 90, contactViewLimit: 20, features: ["One", "Two"], badge: "", isActive: true, sortOrder: 99 };
check("members cannot edit plans", (await call(c.m2, "POST", "/admin/plans", planBody)).status === 403);
check("price must be whole rupees", (await call(c.admin, "POST", "/admin/plans", { ...planBody, priceRupees: 14.5 })).status === 400);
const createdPlan = await call<{ id: string }>(c.admin, "POST", "/admin/plans", planBody, await fresh(c.admin));
const planId = createdPlan.json.data?.id;
check("create plan (code upper-cased)", createdPlan.status === 201 && (await db.plan.findUnique({ where: { id: planId } }))?.code === "E2E_TEST_PLAN");
check("duplicate code: refused", (await call(c.admin, "POST", "/admin/plans", planBody, await fresh(c.admin))).status === 409);
let plansPage = await page(null, "/plans");
check("new plan shows on /plans at once", plansPage.text.includes("E2E Test Plan"));
r = await call(c.admin, "PATCH", `/admin/plans/${planId}`, { ...planBody, priceRupees: 1999 }, await fresh(c.admin));
const planLog = await db.adminAction.findFirst({ where: { action: "PLAN_UPDATE", createdAt: { gte: started } }, orderBy: { createdAt: "desc" } });
check("edit price: logged as before → after", r.status === 200 && /Price ₹1,499 → ₹1,999/.test(planLog?.detail ?? ""), planLog?.detail ?? "");
r = await call(c.admin, "PATCH", `/admin/plans/${planId}`, { ...planBody, priceRupees: 1999, isActive: false }, await fresh(c.admin));
plansPage = await page(null, "/plans");
check("inactive: gone from /plans", r.status === 200 && !plansPage.text.includes("E2E Test Plan"));
check("plans page renders", (await page(c.admin, "/admin/plans")).status === 200);

section("B. Admin: payments, CSV, dashboard, action log");
const pays = await call<{ items: Array<{ isTest: boolean; provider: string }>; total: number }>(c.admin, "GET", "/admin/payments?mode=real&page=1");
check("payments: real only", pays.status === 200 && pays.json.data.items.every((x) => !x.isTest));
const mock = await call<{ items: Array<{ provider: string }> }>(c.admin, "GET", "/admin/payments?provider=mock");
check("payments: by gateway", mock.json.data.items.every((x) => x.provider === "mock"));
const ranged = await call<{ total: number }>(c.admin, "GET", "/admin/payments?from=2099-01-01");
check("payments: by date", ranged.json.data.total === 0);
const csv = await call(c.admin, "GET", "/admin/payments/export?mode=test", undefined, await fresh(c.admin));
check("CSV export", csv.status === 200 && (csv.headers.get("content-type") ?? "").startsWith("text/csv") && csv.text.includes('"Date (IST)"') && /attachment/.test(csv.headers.get("content-disposition") ?? ""));
check("CSV export is admin-only", (await call(c.m2, "GET", "/admin/payments/export")).status === 403);
const mcsv = await call(c.admin, "GET", "/admin/memberships/export?mstatus=ended", undefined, await fresh(c.admin));
check("memberships CSV", mcsv.status === 200 && mcsv.text.includes('"Contact limit"'));
check("payments page renders", (await page(c.admin, "/admin/payments?mode=real")).status === 200);
const dash = await call<{ stats: Record<string, number>; signups: Array<{ day: string; count: number }> }>(c.admin, "GET", "/admin/dashboard");
check("dashboard: 30 days of sign-ups, today included", dash.json.data.signups.length === 30 && dash.json.data.signups.at(-1)!.count >= 1);
check("dashboard: active members, paid members, revenue, open reports", ["activeMembers30d", "paidMembers", "revenuePaise", "openReports"].every((k) => typeof dash.json.data.stats[k] === "number"));
check("dashboard page renders", (await page(c.admin, "/admin")).status === 200);
const log = await call<{ items: Array<{ action: string; adminEmail: string; createdAt: string }> }>(c.admin, "GET", "/admin/log");
const seen = new Set(log.json.data.items.map((x) => x.action));
const expected = ["PROFILE_HIDE", "PROFILE_RESTORE", "MEMBER_WARNED", "REPORTS_RESOLVED", "USER_DELETE", "RATE_LIMIT_RESET", "VERIFICATION_RESENT", "PLAN_CREATE", "PLAN_UPDATE"];
check("action log records every action", expected.every((a) => seen.has(a)), expected.filter((a) => !seen.has(a)).join(","));
check("…with who did it", log.json.data.items.filter((x) => new Date(x.createdAt) >= started).every((x) => x.adminEmail.startsWith("e2e-admin-")));
check("…and members cannot read it", (await call(c.m2, "GET", "/admin/log")).status === 403);
check("log page renders", (await page(c.admin, "/admin/log?action=USER_DELETE")).status === 200);

await cleanup();
await removeTestAdmins();
await db.$disconnect();
console.log(failures ? `\n${failures} check(s) FAILED` : "\nAll showcase / admin / phone checks passed");
process.exit(failures ? 1 : 0);
