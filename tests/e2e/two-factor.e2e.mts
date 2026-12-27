/**
 * The admins' second login step, end to end through the real API: first set-up, codes, reuse, rate limit, backup
 * codes, fresh codes, idle logout, new-device email, reset (local only).
 *
 *   SMTP_HOST= PAYMENT_PROVIDER=mock npx next dev -p 3100 > e2e-server.log 2>&1
 *   BASE_URL=http://localhost:3100 EMAIL_LOG_FILE=e2e-server.log npm run test:e2e:2fa
 */
import { execFileSync } from "node:child_process";
import bcrypt from "bcryptjs";
import { BASE, call, check, db, emailsTo, finish, section, settle } from "./helpers.mjs";
import { adminLogin, currentCode, fresh, makeAdmin, passwordStep, trackAdmin, verifyStep } from "./test-admin.mjs";
import { matchTotp, totpCode, totpStep } from "../../src/server/auth/totp";

const EMAIL = `e2e-2fa-${Date.now()}@example.test`;
const PASSWORD = "Test-Admin-12345";
const DEVICE = { "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36" };
const page = async (cookie: string, path: string) => {
  const res = await fetch(`${BASE}${path}`, { headers: { cookie }, redirect: "manual" });
  return { status: res.status, location: res.headers.get("location") ?? "", text: await res.text() };
};
const session = (userId: string) => db.adminSession.findFirstOrThrow({ where: { userId }, orderBy: { createdAt: "desc" } });

const u = await db.user.create({ data: { email: EMAIL, passwordHash: bcrypt.hashSync(PASSWORD, 4), role: "SUPER_ADMIN", status: "ACTIVE", emailVerifiedAt: new Date() }, select: { id: true } });
trackAdmin(u.id);

try {
  section("First login: nothing works before the authenticator is set up");
  const first = await passwordStep(EMAIL, PASSWORD, DEVICE);
  check("password accepted, set-up asked for", first.status === 200 && first.twoFactor === "SETUP", JSON.stringify(first));
  const c = first.cookie!;
  for (const p of ["/admin/dashboard", "/admin/users", "/admin/log", "/admin/notifications/summary", "/admin/team"]) {
    const r = await call(c, "GET", p);
    check(`API closed: ${p}`, r.status === 403 && r.json.error?.code === "TWO_FACTOR_REQUIRED", `${r.status} ${r.json.error?.code}`);
  }
  check("member API closed too", (await call(c, "GET", "/auth/me")).status === 401);
  const adminPage = await page(c, "/admin");
  check("admin page sends to the set-up, without content", !adminPage.text.includes("Open reports") && (adminPage.location.includes("/two-factor") || adminPage.text.includes("/two-factor")));

  const setup = await call<{ manualKey: string; qr: { size: number; path: string } }>(c, "POST", "/auth/2fa/setup");
  const secret = setup.json.data.manualKey.replace(/\s/g, "");
  check("QR code and manual key", setup.status === 200 && /^[A-Z2-7]{32}$/.test(secret) && setup.json.data.qr.path.startsWith("M"));
  check("asking again shows the same key", (await call<{ manualKey: string }>(c, "POST", "/auth/2fa/setup")).json.data.manualKey === setup.json.data.manualKey);
  const stored = await session(u.id);
  check("the key is encrypted in the database", Boolean(stored.setupSecret) && !stored.setupSecret!.includes(secret));
  const now = totpStep(Date.now());
  const bad = ["000000", "111111", "222222"].find((x) => matchTotp(secret, x, Date.now()) === null)!;
  check("a wrong code is refused", (await call(c, "POST", "/auth/2fa/enable", { code: bad })).json.error?.code === "INVALID_OTP");
  const on = await call<{ backupCodes: string[] }>(c, "POST", "/auth/2fa/enable", { code: totpCode(secret, now) }, DEVICE);
  const backup = on.json.data?.backupCodes ?? [];
  check("the right code turns it on and gives 10 backup codes", on.status === 200 && new Set(backup).size === 10, on.text.slice(0, 200));
  check("the admin panel opens now", (await call(c, "GET", "/admin/dashboard")).status === 200);
  const hashes = await db.adminBackupCode.findMany({ where: { userId: u.id } });
  check("backup codes are stored hashed", hashes.length === 10 && !hashes.some((h) => backup.includes(h.codeHash) || backup.some((b) => h.codeHash.includes(b.replace("-", "")))));
  check("the QR code cannot be fetched again", (await call(c, "POST", "/auth/2fa/setup")).status !== 200);

  section("Every login: password, then code");
  const second = await passwordStep(EMAIL, PASSWORD, DEVICE);
  check("the next login asks for a code", second.twoFactor === "CODE");
  check("nothing works with the password only", (await call(second.cookie!, "GET", "/admin/users")).json.error?.code === "TWO_FACTOR_REQUIRED");
  await db.adminTwoFactor.update({ where: { userId: u.id }, data: { lastUsedStep: totpStep(Date.now()) } });
  check("a code that was used already is refused", (await verifyStep(second.cookie!, totpCode(secret, totpStep(Date.now())))).error?.code === "INVALID_OTP");
  const code = await currentCode({ id: u.id, secret });
  const both = await Promise.all([verifyStep(second.cookie!, code), verifyStep((await passwordStep(EMAIL, PASSWORD)).cookie!, code)]);
  check("two logins with the same code at once: only one works", both.filter((r) => r.status === 200).length === 1, both.map((r) => r.status).join());

  section("Backup codes");
  const third = await passwordStep(EMAIL, PASSWORD);
  check("a backup code works (any case, no dash)", (await verifyStep(third.cookie!, backup[0]!.toLowerCase().replace("-", ""))).status === 200);
  const fourth = await passwordStep(EMAIL, PASSWORD);
  check("…only once", (await verifyStep(fourth.cookie!, backup[0]!)).error?.code === "INVALID_OTP");

  section("Rate limit");
  let last = "";
  for (let i = 0; i < 7; i++) last = (await verifyStep(fourth.cookie!, bad)).error?.code ?? "";
  check("too many wrong codes are stopped", last === "RATE_LIMITED", last);
  check("…also for a right code, until the wait is over", (await verifyStep(fourth.cookie!, await currentCode({ id: u.id, secret }))).error?.code === "RATE_LIMITED");
  await db.rateLimit.deleteMany({ where: { key: { contains: u.id } } });

  section("New device email");
  await settle();
  const mails = await emailsTo(EMAIL);
  check("email on a login from a new device", mails.some((m) => /new device/i.test(m.subject) && m.text.includes("Chrome")), mails.map((m) => m.subject).join(" | "));
  const p5 = await passwordStep(EMAIL, PASSWORD, DEVICE);
  const v5 = await verifyStep(p5.cookie!, await currentCode({ id: u.id, secret }), DEVICE);
  await settle();
  const before = (await emailsTo(EMAIL)).length;
  const p6 = await passwordStep(EMAIL, PASSWORD, DEVICE);
  await verifyStep(`${p6.cookie}; ${v5.device}`, await currentCode({ id: u.id, secret }), DEVICE);
  await settle();
  check("no email for a device already used", (await emailsTo(EMAIL)).length === before && Boolean(v5.device));

  section("Fresh code before sensitive actions");
  const boss = await makeAdmin();
  const demo = await db.user.findFirstOrThrow({ where: { email: "test20@example.test" }, select: { id: true } });
  const plan = await db.plan.findFirstOrThrow();
  const planBody = { code: plan.code, name: plan.name, priceRupees: plan.pricePaise / 100, durationDays: plan.durationDays, contactViewLimit: plan.contactViewLimit };
  const sensitive: Array<[string, string, string, unknown]> = [
    ["delete a member", "POST", `/admin/users/${demo.id}/delete`, {}],
    ["download members", "GET", "/admin/users/export", undefined],
    ["download payments", "GET", "/admin/payments/export", undefined],
    ["download memberships", "GET", "/admin/memberships/export", undefined],
    ["add an admin", "POST", "/admin/team", { email: `x-${EMAIL}`, password: PASSWORD, role: "ADMIN" }],
    ["change an admin", "PATCH", `/admin/team/${u.id}`, { action: "disable" }],
    ["remove an admin", "DELETE", `/admin/team/${u.id}`, undefined],
    ["new backup codes", "POST", "/admin/security/backup-codes", undefined],
    ["reset own 2FA", "POST", "/admin/security/reset", undefined],
  ];
  for (const [what, method, path, body] of sensitive) {
    const none = await call(boss.cookie, method, path, body);
    const wrong = await call(boss.cookie, method, path, body, { "x-2fa-code": "abcdef" });
    check(`${what}: refused without a right code`, none.json.error?.code === "FRESH_CODE_REQUIRED" && wrong.json.error?.code === "INVALID_OTP", `${none.json.error?.code} ${wrong.json.error?.code}`);
    await db.rateLimit.deleteMany({ where: { key: { contains: boss.id } } });
  }
  const planTry = await call(boss.cookie, "PATCH", `/admin/plans/${plan.id}`, planBody);
  check("edit a plan: refused without a code", planTry.status === 400 || planTry.json.error?.code === "FRESH_CODE_REQUIRED", planTry.text.slice(0, 200));
  const h = await fresh(boss.cookie);
  check("a fresh code works", (await call(boss.cookie, "GET", "/admin/payments/export", undefined, h)).status === 200);
  check("…once", (await call(boss.cookie, "GET", "/admin/payments/export", undefined, h)).json.error?.code === "INVALID_OTP");

  section("30 minutes idle");
  const idle = await makeAdmin();
  const ago = (min: number) => new Date(Date.now() - min * 60_000);
  await db.adminSession.updateMany({ where: { userId: idle.id }, data: { lastActiveAt: ago(20) } });
  await call(idle.cookie, "GET", "/admin/notifications/summary");
  check("the bell's own checks do not count as activity", (await session(idle.id)).lastActiveAt! < ago(19));
  check("20 minutes: still logged in", (await call(idle.cookie, "GET", "/admin/dashboard")).status === 200);
  check("…and that counts as activity", (await session(idle.id)).lastActiveAt! > ago(2));
  await db.adminSession.updateMany({ where: { userId: idle.id }, data: { lastActiveAt: ago(31) } });
  check("31 minutes: logged out", (await call(idle.cookie, "GET", "/admin/dashboard")).status === 401);
  check("…for the pages too", (await page(idle.cookie, "/admin")).text.includes("Open reports") === false);

  section("Lost phone");
  const again = await adminLogin(idle);
  execFileSync(process.execPath, ["node_modules/tsx/dist/cli.mjs", "scripts/reset-2fa.mts", idle.email], { stdio: "pipe" });
  check("server command: logged out", (await call(again, "GET", "/admin/dashboard")).status === 401);
  check("…and the next login sets up a new authenticator", (await passwordStep(idle.email, idle.password)).twoFactor === "SETUP");
  check("…recorded in the log", (await db.adminAction.count({ where: { adminId: idle.id, action: "TWO_FACTOR_RESET" } })) === 1);
  const own = await call(boss.cookie, "POST", "/admin/security/reset", undefined, await fresh(boss.cookie));
  check("an admin can reset their own with a fresh code", own.status === 200 && (await call(boss.cookie, "GET", "/admin/dashboard")).status === 401);
} finally {
  await db.adminAction.deleteMany({ where: { targetLabel: { contains: "@example.test" } } });
}
await finish("two-factor");
