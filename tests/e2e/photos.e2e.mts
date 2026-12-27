/**
 * End-to-end photo checks against a running app (local only: it uses the demo members and changes their data).
 *
 *   npm run dev                      # in another terminal (SMTP_HOST empty is fine)
 *   npm run test:e2e:photos          # BASE_URL defaults to http://localhost:3000
 *
 * Needs the demo data from `npm run db:seed` (test01..test04@example.test) and the admin from .env.
 * Optional: DEV_LOG=<file with the dev server's output> also checks the "photo was removed" email.
 */
import "dotenv/config";
import { existsSync, readFileSync } from "node:fs";
import { readFile, readdir, rm } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { db } from "../../src/server/db";
import { adminSession, removeTestAdmins } from "./test-admin.mjs";
import { toFormValues } from "../../src/lib/profile-form-values";
import type { MyProfile } from "../../src/server/services/profile.service";
import * as fx from "../fixtures";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const UPLOAD_DIR = path.resolve(process.env.UPLOAD_DIR ?? "./storage/uploads");
const DEV_LOG = process.env.DEV_LOG;
const EMAILS = { f1: "test01@example.test", m2: "test02@example.test", f3: "test03@example.test", m4: "test04@example.test" } as const;
type Who = keyof typeof EMAILS | "admin";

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

// ─── Helpers ───────────────────────────────────────────────

const users = await db.user.findMany({
  where: { email: { in: Object.values(EMAILS) } },
  select: { id: true, email: true, profile: { select: { id: true, profileCode: true } } },
});
const byEmail = (email: string) => {
  const u = users.find((x) => x.email === email);
  if (!u?.profile) throw new Error(`Demo member ${email} is missing. Run npm run db:seed first.`);
  return { id: u.id, profileId: u.profile.id, code: u.profile.profileCode };
};
const M = { f1: byEmail(EMAILS.f1), m2: byEmail(EMAILS.m2), f3: byEmail(EMAILS.f3), m4: byEmail(EMAILS.m4) };
const fileKeys = (storageKey: string) => [`${storageKey}.lg.webp`, `${storageKey}.th.webp`];
const onDisk = (key: string) => existsSync(path.join(UPLOAD_DIR, key));

async function cleanup() {
  const profileIds = Object.values(M).map((m) => m.profileId);
  const photos = await db.photo.findMany({ where: { profileId: { in: profileIds } }, select: { storageKey: true } });
  for (const p of photos) for (const k of fileKeys(p.storageKey)) await rm(path.join(UPLOAD_DIR, k), { force: true });
  await db.photo.deleteMany({ where: { profileId: { in: profileIds } } });
  await db.profile.updateMany({ where: { id: { in: profileIds } }, data: { photoVisibility: "ALL_MEMBERS" } });
  const userIds = Object.values(M).map((m) => m.id);
  await db.subscription.deleteMany({ where: { userId: { in: userIds } } });
  await db.payment.deleteMany({ where: { order: { userId: { in: userIds } } } });
  await db.order.deleteMany({ where: { userId: { in: userIds } } });
  await db.rateLimit.deleteMany({ where: { OR: [{ key: { contains: "example.test" } }, { key: { contains: "198.51.100." } }] } });
}

let ip = 20;
async function login(who: Who): Promise<string> {
  const email = who === "admin" ? process.env.ADMIN_EMAIL : EMAILS[who];
  const password = who === "admin" ? process.env.ADMIN_PASSWORD : "TestUser123";
  const res = await fetch(`${BASE}/api/v1/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": `198.51.100.${ip++}` },
    body: JSON.stringify({ email, password }),
  });
  const cookie = res.headers.get("set-cookie")?.split(";")[0];
  if (!cookie) throw new Error(`Could not log in as ${who} (${res.status})`);
  return cookie;
}

interface Res<T = unknown> {
  status: number;
  text: string;
  json: { success: boolean; data: T; error: { code: string; message: string } | null };
  headers: Headers;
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
    /* image or HTML */
  }
  return { status: res.status, text, json, headers: res.headers };
}

interface MyPhotos {
  photos: Array<{ id: string; status: string; isPrimary: boolean; removedReason: string | null }>;
  visibility: string;
}
async function upload(cookie: string | null, data: Buffer, name = "photo.jpg", type = "image/jpeg"): Promise<Res<MyPhotos>> {
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(data)], { type }), name);
  const res = await fetch(`${BASE}/api/v1/me/photos`, { method: "POST", headers: cookie ? { cookie } : {}, body: form });
  const text = await res.text();
  let json = {} as Res<MyPhotos>["json"];
  try {
    json = JSON.parse(text);
  } catch {
    /* not JSON */
  }
  return { status: res.status, text, json, headers: res.headers };
}
async function image(cookie: string | null, id: string, size = "lg") {
  const res = await fetch(`${BASE}/api/v1/photos/${id}/${size}`, { headers: cookie ? { cookie } : {} });
  return { status: res.status, type: res.headers.get("content-type"), cache: res.headers.get("cache-control"), body: Buffer.from(await res.arrayBuffer()) };
}
const cardFor = async (cookie: string, code: string) => {
  const r = await call<{ items: Array<{ profileCode: string; photo: { kind: string; id?: string } }> }>(cookie, "GET", "/search?page=1");
  // test01 / test03 are on the first page of the demo data; fall back to the profile API otherwise.
  const hit = r.json.data.items.find((i) => i.profileCode === code);
  if (hit) return { photo: hit.photo, raw: r.text };
  const p = await call<{ card: { photo: { kind: string; id?: string } } }>(cookie, "GET", `/profiles/${code}`);
  return { photo: p.json.data.card.photo, raw: p.text };
};

// ─── Run ───────────────────────────────────────────────────

await cleanup();
const c = { f1: await login("f1"), m2: await login("m2"), f3: await login("f3"), m4: await login("m4"), admin: await adminSession() };

section("Upload rules");
let r = await upload(null, await fx.jpegWithGps());
check("must be logged in to upload", r.status === 401, String(r.status));
r = await upload(c.f1, fx.textFile(), "photo.jpg", "image/jpeg");
check("a text file named .jpg is refused (real type is checked)", r.status === 415 && /JPG, PNG, WEBP or HEIC/.test(r.json.error?.message ?? ""), `${r.status} ${r.json.error?.message}`);
r = await upload(c.f1, await fx.gif(), "anim.gif", "image/gif");
check("GIF is refused", r.status === 415, String(r.status));
r = await upload(c.f1, fx.oversized(), "big.jpg", "image/jpeg");
check("over 5 MB is refused", r.status === 413 && /5 MB/.test(r.json.error?.message ?? ""), `${r.status} ${r.json.error?.message}`);
r = await upload(c.f1, await fx.tinyJpeg());
check("too-small photo is refused", r.status === 415 && /too small/.test(r.json.error?.message ?? ""), r.json.error?.message);

r = await upload(c.f1, await fx.jpegWithGps(), "IMG_0001.jpg");
check("JPEG with GPS uploads", r.status === 201 && r.json.data.photos.length === 1, String(r.status));
const first = r.json.data.photos[0]!;
check("new photo is live straight away and is the main photo", first.status === "LIVE" && first.isPrimary);

const stored = await db.photo.findUniqueOrThrow({ where: { id: first.id } });
check("random file name (original name not used)", /^photos\/[0-9a-f]{2}\/[0-9a-f]{32}$/.test(stored.storageKey) && !stored.storageKey.includes("IMG_0001"), stored.storageKey);
check("large + thumbnail are saved in UPLOAD_DIR", fileKeys(stored.storageKey).every(onDisk));
const folder = await readdir(path.join(UPLOAD_DIR, path.dirname(stored.storageKey)));
const mine = folder.filter((f) => f.startsWith(path.basename(stored.storageKey)));
check("only the two processed files exist (no original)", mine.length === 2 && mine.every((f) => f.endsWith(".webp")), mine.join(", "));
// Read into memory first: sharp keeps files open by path, which blocks deleting them on Windows.
const disk = await sharp(await readFile(path.join(UPLOAD_DIR, `${stored.storageKey}.lg.webp`))).metadata();
check("stored file has no EXIF/GPS", disk.format === "webp" && disk.exif === undefined && disk.width! <= 1200 && disk.height! <= 1200, `${disk.width}×${disk.height}`);

const heic = await fx.heicSample();
if (heic) {
  r = await upload(c.f1, heic, "IMG_0002.HEIC", "image/heic");
  check("HEIC (iPhone) uploads", r.status === 201 && r.json.data.photos.length === 2, `${r.status} ${r.json.error?.message ?? ""}`);
  const huge = await fx.heicHuge();
  if (huge) {
    r = await upload(c.f1, huge, "IMG_48MP.HEIC", "image/heic");
    check("HEIC over 25 megapixels is refused", r.status === 415 && /too many pixels/.test(r.json.error?.message ?? ""), `${r.status} ${r.json.error?.message}`);
  }
} else {
  console.log("SKIP  HEIC upload (sample could not be downloaded)");
  await upload(c.f1, await fx.png());
}

section("Who can see a new photo (no pre-approval)");
let img = await image(c.f1, first.id);
check("owner sees their photo (WebP, private cache)", img.status === 200 && img.type === "image/webp" && img.cache?.startsWith("private") === true, `${img.status} ${img.type} ${img.cache}`);
check("served file has no EXIF", (await sharp(img.body).metadata()).exif === undefined && !img.body.includes(fx.EXIF_MARKER));
img = await image(c.f1, first.id, "th");
check("thumbnail is 400px wide", img.status === 200 && (await sharp(img.body).metadata()).width === 400);
check("no other sizes exist (no way to the original)", (await image(c.f1, first.id, "original")).status === 404);
check("logged out: 401", (await image(null, first.id)).status === 401);
img = await image(c.m2, first.id);
check("other member (opposite gender) sees it at once", img.status === 200 && img.type === "image/webp", String(img.status));
check("same gender cannot see it", (await image(c.f3, first.id)).status === 404);
const adminImage = (cookie: string | null, id: string) => fetch(`${BASE}/api/v1/admin/photos/${id}/lg`, { headers: cookie ? { cookie } : {} });
const seen = await adminImage(c.admin, first.id);
check("admin sees it through the admin route, not cached", seen.status === 200 && seen.headers.get("content-type") === "image/webp" && (seen.headers.get("cache-control") ?? "").includes("no-store"));
check("…not through the members' route", (await image(c.admin, first.id)).status !== 200);
check("members and visitors cannot use the admin route", (await adminImage(c.m2, first.id)).status === 403 && (await adminImage(c.f1, first.id)).status === 403 && (await adminImage(null, first.id)).status === 401);
check("unknown / guessed id: 404", (await image(c.m2, "cmxxxxxxxxxxxxxxxxxxxxxxx")).status === 404);
check("path tricks in the id: 404", (await image(c.m2, "..%2F..%2F.env")).status === 404);
let card = await cardFor(c.m2, M.f1.code);
check("search card shows the photo straight away", card.photo.kind === "PHOTO" && card.photo.id === first.id, JSON.stringify(card.photo));

section("Admin: new photos list and removal");
interface Gallery { items: Array<{ id: string; profileCode: string; removed: boolean }>; counts: Record<string, number> }
const q = await call<Gallery>(c.admin, "GET", "/admin/photos?tab=new");
check("photo is in the admin's new photos list", q.json.data.items.some((p) => p.id === first.id && p.profileCode === M.f1.code));
check("members cannot open the list", (await call(c.m2, "GET", "/admin/photos")).status === 403);
const mineNow = await call<MyPhotos>(c.f1, "GET", "/me/photos");
const second = mineNow.json.data.photos[1]!;
check("members cannot remove photos", (await call(c.m2, "POST", `/admin/photos/${second.id}/remove`, { reason: "x" })).status === 403);
check("removing needs a reason", (await call(c.admin, "POST", `/admin/photos/${second.id}/remove`, { reason: " " })).status === 400);
const mark = DEV_LOG && existsSync(DEV_LOG) ? readFileSync(DEV_LOG, "utf8").length : -1;
r = await call(c.admin, "POST", `/admin/photos/${second.id}/remove`, { reason: "Please add a photo where your face is clearly visible." });
check("admin removes a photo with a reason", r.status === 200);
check("…twice is refused", (await call(c.admin, "POST", `/admin/photos/${second.id}/remove`, { reason: "again" })).status === 409);
const gone = await call<Gallery>(c.admin, "GET", "/admin/photos?tab=removed");
check("…it is under Removed, and the admin can still see the file", gone.json.data.items.some((p) => p.id === second.id && p.removed) && (await adminImage(c.admin, second.id)).status === 200);
check("…and no longer under All", !(await call<Gallery>(c.admin, "GET", "/admin/photos")).json.data.items.some((p) => p.id === second.id));
const afterRemove = await call<MyPhotos>(c.f1, "GET", "/me/photos");
const removed = afterRemove.json.data.photos.find((p) => p.id === second.id);
check("owner sees it as removed, with the reason", removed?.status === "REMOVED" && removed.removedReason === "Please add a photo where your face is clearly visible.");
check("removed photo is hidden from others", (await image(c.m2, second.id)).status === 404);
check("owner still sees it (to know which one)", (await image(c.f1, second.id)).status === 200);
check("a removed photo cannot be made the main photo", (await call(c.f1, "POST", `/me/photos/${second.id}/primary`)).status === 409);
let view = await call<{ photoIds: string[] }>(c.m2, "GET", `/profiles/${M.f1.code}`);
check("profile page lists only live photos", JSON.stringify(view.json.data.photoIds) === JSON.stringify([first.id]), JSON.stringify(view.json.data.photoIds));
if (mark >= 0) {
  await new Promise((res) => setTimeout(res, 800));
  check("'photo was removed' email sent", readFileSync(DEV_LOG!, "utf8").slice(mark).includes("One of your photos was removed"));
}
r = await call(c.admin, "POST", `/admin/photos/${first.id}/remove`, { reason: "Test: removing the main photo." });
const afterMain = (await call<MyPhotos>(c.f1, "GET", "/me/photos")).json.data.photos;
check("a removed photo is never left as the main photo", r.status === 200 && afterMain.every((p) => !(p.isPrimary && p.status === "REMOVED")), JSON.stringify(afterMain));
card = await cardFor(c.m2, M.f1.code);
check("with every photo removed, the search card shows no photo", card.photo.kind === "NONE" && !card.raw.includes(first.id), JSON.stringify(card.photo));
// Put the main photo back for the next checks.
await db.photo.update({ where: { id: first.id }, data: { status: "LIVE", removedReason: null, removedAt: null, removedById: null, isPrimary: true } });

section("Privacy: paid members only");
r = await call<MyPhotos>(c.f1, "PATCH", "/me/photos/visibility", { visibility: "PAID_MEMBERS" });
check("owner switches to paid members only", r.status === 200 && r.json.data.visibility === "PAID_MEMBERS");
const status = await db.profile.findUniqueOrThrow({ where: { id: M.f1.profileId }, select: { status: true } });
check("…and the profile stays live", status.status === "LIVE");
card = await cardFor(c.m2, M.f1.code);
check("free member: blurred placeholder, and no photo id is sent", card.photo.kind === "PAID_ONLY" && !card.raw.includes(first.id), JSON.stringify(card.photo));
check("free member: the photo URL is refused", (await image(c.m2, first.id)).status === 404);
view = await call<{ photoIds: string[] }>(c.m2, "GET", `/profiles/${M.f1.code}`);
check("free member: profile API has no photo ids", view.json.data.photoIds.length === 0 && !view.text.includes(first.id));
const pageHtml = await (await fetch(`${BASE}/profile/${M.f1.code}`, { headers: { cookie: c.m2 } })).text();
check("free member: profile page source has no photo id", !pageHtml.includes(first.id) && pageHtml.includes("Upgrade to see photos"));

const order = await call<{ orderId: string }>(c.m2, "POST", "/orders", { planCode: "GOLD" });
await call(c.m2, "POST", `/payments/test/${order.json.data.orderId}`, { outcome: "SUCCESS" });
check("paid member sees the photo", (await image(c.m2, first.id)).status === 200);
card = await cardFor(c.m2, M.f1.code);
check("paid member: card shows the photo", card.photo.kind === "PHOTO" && card.photo.id === first.id);

// Save the profile exactly as the editor does (form values, without photoVisibility).
const own = await call<{ profile: MyProfile }>(c.f1, "GET", "/me/profile");
r = await call(c.f1, "PATCH", "/me/profile", { ...toFormValues(own.json.data.profile), photoVisibility: undefined });
const vis = await db.profile.findUniqueOrThrow({ where: { id: M.f1.profileId }, select: { photoVisibility: true } });
check("saving the profile form does not reset photo privacy", r.status === 200 && vis.photoVisibility === "PAID_MEMBERS", `${r.status} ${vis.photoVisibility}`);
check("saving a live profile keeps it live (no re-review)", (await db.profile.findUniqueOrThrow({ where: { id: M.f1.profileId }, select: { status: true } })).status === "LIVE");
await call(c.f1, "PATCH", "/me/photos/visibility", { visibility: "ALL_MEMBERS" });

section("Order, main photo, delete, limit of 6");
await call(c.f1, "DELETE", `/me/photos/${second.id}`);
for (let i = 0; i < 3; i++) await upload(c.f1, await fx.png(800 + i * 10, 1000));
const list = (await call<MyPhotos>(c.f1, "GET", "/me/photos")).json.data.photos;
check("4 photos now", list.length === 4, String(list.length));
const target = list[2]!;
r = await call<MyPhotos>(c.f1, "POST", `/me/photos/${target.id}/primary`);
const primaries = r.json.data.photos.filter((p) => p.isPrimary);
check("set main photo: exactly one main photo", primaries.length === 1 && primaries[0]!.id === target.id);
const reversed = [...list].reverse().map((p) => p.id);
r = await call<MyPhotos>(c.f1, "PATCH", "/me/photos/order", { ids: reversed });
check("reorder", JSON.stringify(r.json.data.photos.map((p) => p.id)) === JSON.stringify(reversed));
check("reorder with a missing photo is refused", (await call(c.f1, "PATCH", "/me/photos/order", { ids: reversed.slice(1) })).status === 409);
check("cannot reorder someone else's photos", (await call(c.m2, "PATCH", "/me/photos/order", { ids: reversed })).status !== 200);
check("cannot delete someone else's photo", (await call(c.m2, "DELETE", `/me/photos/${target.id}`)).status === 404);
check("cannot make someone else's photo main", (await call(c.m2, "POST", `/me/photos/${target.id}/primary`)).status === 404);

const targetKey = (await db.photo.findUniqueOrThrow({ where: { id: target.id } })).storageKey;
r = await call<MyPhotos>(c.f1, "DELETE", `/me/photos/${target.id}`);
check("delete the main photo: the first remaining one becomes main", r.json.data.photos.length === 3 && r.json.data.photos[0]!.isPrimary && r.json.data.photos.filter((p) => p.isPrimary).length === 1);
check("…and its files are removed from disk", fileKeys(targetKey).every((k) => !onDisk(k)));

await upload(c.f1, await fx.png(820, 1000));
await upload(c.f1, await fx.png(830, 1000));
const [a, b] = await Promise.all([upload(c.f1, await fx.png(840, 1000)), upload(c.f1, await fx.png(850, 1000))]);
const total = await db.photo.count({ where: { profileId: M.f1.profileId } });
check("two uploads at once at 5 photos: only one gets in", total === 6 && [a.status, b.status].sort().join(",") === "201,409", `${a.status}, ${b.status}, total ${total}`);
r = await upload(c.f1, await fx.png());
check("7th photo is refused", r.status === 409 && /up to 6/.test(r.json.error?.message ?? ""), r.json.error?.message);
const orphans = (await db.photo.findMany({ where: { profileId: M.f1.profileId } })).flatMap((p) => fileKeys(p.storageKey));
check("every photo row has its files", orphans.every(onDisk));

await cleanup();
await removeTestAdmins();
await db.$disconnect();
console.log(failures ? `\n${failures} check(s) FAILED` : "\nAll photo checks passed");
process.exit(failures ? 1 : 0);
