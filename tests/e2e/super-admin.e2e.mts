/**
 * Super admin panel: roles, Team, Members (tabs, details, disable / activate, notes), bell, dashboard and downloads
 * (local only). The authenticator itself has its own suite (npm run test:e2e:2fa).
 *
 *   SMTP_HOST= PAYMENT_PROVIDER=mock npx next dev -p 3100 > e2e-server.log 2>&1
 *   BASE_URL=http://localhost:3100 EMAIL_LOG_FILE=e2e-server.log npm run test:e2e:superadmin
 *
 * Needs `npm run db:seed` and TOTP_ENCRYPTION_KEY in .env. Creates throwaway e2e-* logins and removes them at the end.
 */
import { BASE, call, check, db, demo, emailsTo, finish, fresh, grantPlan, login, makeAdmin, makeMember, removeMembers, section, session, settle } from "./helpers.mjs";
import { passwordStep, trackAdmin } from "./test-admin.mjs";

const started = new Date();
const PASSWORD = "Team-Pass-12345";
const EMAIL = `e2e-team-${Date.now()}@example.test`;
interface TeamRow { id: string; email: string; role: string; active: boolean; twoFactor: boolean }
interface Bell { items: Array<{ id: string; type: string; title: string; link: string; read: boolean }> }

const page = async (cookie: string, path: string) => {
  const res = await fetch(`${BASE}${path}`, { headers: { cookie }, redirect: "manual" });
  return { status: res.status, location: res.headers.get("location") ?? "", text: await res.text() };
};
const members: string[] = [];
const realSupers = await db.user.findMany({ where: { role: "SUPER_ADMIN", status: "ACTIVE" }, select: { id: true } });

try {
  const bossA = await makeAdmin();
  const adminA = await makeAdmin("ADMIN");
  const boss = bossA.cookie;
  const admin = adminA.cookie;
  const member = await demo("test13@example.test");
  const memberCookie = await session(member.email);

  section("Team");
  const f = () => fresh(boss);
  const weak = await call(boss, "POST", "/admin/team", { email: EMAIL, password: "short", role: "ADMIN" });
  check("a short password is refused", weak.status === 400 && Boolean(weak.json.error?.fields?.password));
  check("a member's email is refused", (await call(boss, "POST", "/admin/team", { email: member.email, password: PASSWORD, role: "ADMIN" }, await f())).status === 409);
  const added = await call<{ id: string }>(boss, "POST", "/admin/team", { email: EMAIL.toUpperCase(), password: PASSWORD, role: "ADMIN" }, await f());
  check("super admin adds an admin", added.status === 201, added.text);
  const id = added.json.data.id;
  trackAdmin(id);
  check("the new admin must set up an authenticator first", (await passwordStep(EMAIL, PASSWORD)).twoFactor === "SETUP");
  const list = await call<{ items: TeamRow[] }>(boss, "GET", "/admin/team");
  check("the team list shows them, authenticator not set up", list.json.data.items.some((t) => t.id === id && t.role === "ADMIN" && t.active && !t.twoFactor));
  check("the team list has no secrets", !/passwordHash|\$2[aby]\$|"secret"/.test(list.text));
  const patch = async (cookie: string, target: string, action: string) => call(cookie, "PATCH", `/admin/team/${target}`, { action }, cookie === boss ? await f() : {});
  check("nobody changes their own access", (await patch(boss, bossA.id, "disable")).status === 403);
  check("nobody removes themselves", (await call(boss, "DELETE", `/admin/team/${bossA.id}`, undefined, await f())).status === 403);
  check("a member cannot be turned into an admin here", (await patch(boss, member.userId, "make_super")).status === 404);
  check("promote works straight away", (await patch(boss, adminA.id, "make_super")).status === 200 && (await call(admin, "GET", "/admin/team")).status === 200);
  check("demote works straight away", (await patch(boss, adminA.id, "make_admin")).status === 200 && (await call(admin, "GET", "/admin/team")).status === 403);
  check("disable", (await patch(boss, id, "disable")).status === 200 && (await login(EMAIL, PASSWORD)).code === "ACCOUNT_BLOCKED");
  check("enable", (await patch(boss, id, "enable")).status === 200 && (await login(EMAIL, PASSWORD)).status === 200);

  section("The last super admin");
  // Two super admins who disable each other at the same moment: one must stay. The real ones step aside for a moment.
  const rival = await makeAdmin();
  await db.user.updateMany({ where: { id: { in: realSupers.map((x) => x.id) } }, data: { role: "ADMIN" } });
  try {
    const [h1, h2] = [await fresh(boss), await fresh(rival.cookie)];
    const r = await Promise.all([
      call(boss, "PATCH", `/admin/team/${rival.id}`, { action: "disable" }, h1),
      call(rival.cookie, "PATCH", `/admin/team/${bossA.id}`, { action: "disable" }, h2),
    ]);
    const left = await db.user.count({ where: { role: "SUPER_ADMIN", status: "ACTIVE" } });
    check("two super admins disabling each other: one is always left", left === 1 && r.filter((x) => x.status === 200).length === 1, `${left} left, ${r.map((x) => x.status)}`);
  } finally {
    await db.user.updateMany({ where: { id: { in: realSupers.map((x) => x.id) } }, data: { role: "SUPER_ADMIN" } });
    await db.user.update({ where: { id: bossA.id }, data: { status: "ACTIVE", blockedReason: null, tokenVersion: 0 } });
  }

  section("Removing an admin");
  await call(admin, "GET", `/admin/users/${member.userId}`); // something for the log
  check("removed", (await call(boss, "DELETE", `/admin/team/${adminA.id}`, undefined, await f())).status === 200);
  check("logged out at once", (await call(admin, "GET", "/admin/dashboard")).status === 401);
  check("cannot log in", (await login(adminA.email, adminA.password)).status === 401);
  check("not on the list any more", !(await call<{ items: TeamRow[] }>(boss, "GET", "/admin/team")).json.data.items.some((t) => t.id === adminA.id));

  section("What an admin, a member and a visitor cannot do");
  const plain = (await makeAdmin("ADMIN")).cookie;
  const superOnly: Array<[string, string, unknown?]> = [
    ["GET", "/admin/team"], ["POST", "/admin/team", { email: `x-${EMAIL}`, password: PASSWORD, role: "SUPER_ADMIN" }], ["PATCH", `/admin/team/${id}`, { action: "make_super" }],
    ["DELETE", `/admin/team/${id}`], ["GET", "/admin/plans"], ["POST", "/admin/plans", {}], ["GET", "/admin/users/export"], ["GET", "/admin/payments/export"], ["GET", "/admin/memberships/export"],
  ];
  for (const [method, path, body] of superOnly) {
    const s = await Promise.all([plain, memberCookie, null].map(async (k) => (await call(k, method, path, body, k === plain ? await fresh(plain) : {})).status));
    check(`${method} ${path.replace(id, ":id")}: super admin only`, s.join() === "403,403,401", s.join());
  }
  const adminOnly: Array<[string, string, unknown?]> = [
    ["GET", "/admin/dashboard"], ["GET", "/admin/users"], ["GET", `/admin/users/${member.userId}`], ["POST", `/admin/users/${member.userId}/disable`, { reason: "nope" }], ["POST", `/admin/users/${member.userId}/activate`],
    ["POST", `/admin/users/${member.userId}/notes`, { body: "x" }], ["POST", `/admin/users/${member.userId}/delete`, {}], ["GET", "/admin/photos"], ["GET", "/admin/photos/abc/lg"], ["GET", "/admin/notifications"],
    ["GET", "/admin/notifications/summary"], ["POST", "/admin/notifications/read", { all: true }], ["POST", "/admin/security/backup-codes"], ["POST", "/admin/security/reset"], ["GET", "/admin/log"], ["GET", "/admin/payments"], ["GET", "/admin/reports"],
  ];
  for (const [method, path, body] of adminOnly) {
    const s = await Promise.all([memberCookie, null].map(async (k) => (await call(k, method, path, body)).status));
    check(`${method} ${path.replace(member.userId, ":id")}: closed to members and visitors`, s.join() === "403,401", s.join());
  }
  const [pTeam, pPlans, pUsers, bUsers] = await Promise.all([page(plain, "/admin/team"), page(plain, "/admin/plans"), page(plain, "/admin/users?kind=demo"), page(boss, "/admin/users?kind=demo")]);
  check("Team and Plans pages are closed to admins", !pTeam.text.includes("Authenticator on") && !pPlans.text.includes("Add a plan"));
  check("only super admins get the download button", bUsers.text.includes("Download (CSV)") && !pUsers.text.includes("Download (CSV)"));

  section("Members: tabs");
  const total = async (q: string) => (await call<{ total: number }>(boss, "GET", `/admin/users?${q}`)).json.data.total;
  const has = async (tab: string, m: { userId: string; profileCode: string }) =>
    (await call<{ items: Array<{ id: string }> }>(boss, "GET", `/admin/users?tab=${tab}&q=${m.profileCode}`)).json.data.items.some((x) => x.id === m.userId);
  const M = await makeMember("panel", "FEMALE");
  const N = await makeMember("panel2", "MALE");
  members.push(M.userId, N.userId);
  check("new member: New today and Live", (await has("today", M)) && (await has("live", M)) && !(await has("inactive", M)) && !(await has("paid", M)));
  await db.user.update({ where: { id: M.userId }, data: { createdAt: new Date(Date.now() - 40 * 86_400_000) } });
  check("joined 40 days ago, no login since: Inactive, not New today", (await has("inactive", M)) && !(await has("today", M)));
  await grantPlan(M.userId, (await db.plan.findFirstOrThrow({ where: { isActive: true } })).code);
  check("with a running plan: Paid", (await has("paid", M)) && !(await has("expired", M)));
  await db.subscription.updateMany({ where: { userId: M.userId }, data: { endsAt: new Date(Date.now() - 1000) } });
  check("after it ends: Expired", (await has("expired", M)) && !(await has("paid", M)));
  await db.profile.update({ where: { userId: M.userId }, data: { status: "DRAFT" } });
  check("draft profile: Profile incomplete", (await has("incomplete", M)) && !(await has("live", M)));
  await db.profile.update({ where: { userId: M.userId }, data: { status: "HIDDEN" } });
  check("hidden by the team: Hidden", (await has("hidden", M)) && !(await has("live", M)));
  await db.profile.update({ where: { userId: M.userId }, data: { status: "LIVE" } });
  await db.user.update({ where: { id: N.userId }, data: { status: "PENDING_VERIFICATION", emailVerifiedAt: null } });
  check("email not verified", (await has("unverified", N)) && !(await has("live", N)));
  await db.user.update({ where: { id: N.userId }, data: { status: "ACTIVE", emailVerifiedAt: new Date() } });
  const [all, real, demoOnly, women, men, future] = await Promise.all(["", "kind=real", "kind=demo", "gender=FEMALE", "gender=MALE", "from=2099-01-01"].map(total));
  check("real + demo = everyone; women + men = everyone", real! + demoOnly! === all && women! + men! === all, `${real}+${demoOnly}, ${women}+${men}, ${all}`);
  check("nobody registered in the future; a bad date is ignored", future === 0 && (await total("from=2026-13-45")) === all);

  section("Member page");
  const views = () => db.adminAction.count({ where: { action: "MEMBER_VIEW", targetUserId: M.userId } });
  const v0 = await views();
  const mp = await page(plain, `/admin/users/${M.userId}`);
  check("an admin sees contact, full details, notes, logins", mp.status === 200 && ["Annual income", M.email, "Private notes", "Login history", "Interests"].every((x) => mp.text.includes(x)));
  check("opening it is logged", (await views()) === v0 + 1);
  const detail = await call(plain, "GET", `/admin/users/${M.userId}`);
  check("the API gives the same, no password or codes", detail.text.includes("fullProfile") && !/passwordHash|codeHash|\$2[aby]\$/.test(detail.text));
  check("…and is logged too", (await views()) === v0 + 2);
  check("add a note", (await call(plain, "POST", `/admin/users/${M.userId}/notes`, { body: "Called, all fine." })).status === 201 && (await page(boss, `/admin/users/${M.userId}`)).text.includes("Called, all fine."));
  check("an empty note is refused", (await call(plain, "POST", `/admin/users/${M.userId}/notes`, { body: "  " })).status === 400);
  const mc = await session(M.email);
  check("the member's own data never has the notes", !(await call(mc, "GET", "/me/profile")).text.includes("Called, all fine"));
  check("their login is in the history", (await call<{ logins: unknown[] }>(boss, "GET", `/admin/users/${M.userId}`)).json.data.logins.length === 1);

  section("Disable and activate");
  check("a reason is needed", (await call(plain, "POST", `/admin/users/${M.userId}/disable`, { reason: "" })).status === 400);
  const other = await session(N.email);
  const found = async () => (await call(other, "GET", `/profiles/${M.profileCode}`)).status;
  check("before: other members see the profile", (await found()) === 200);
  check("disabled", (await call(plain, "POST", `/admin/users/${M.userId}/disable`, { reason: "Asking members for money." })).status === 200);
  check("logged out everywhere, cannot log in", (await call(mc, "GET", "/me/profile")).status === 401 && (await login(M.email)).code === "ACCOUNT_BLOCKED");
  check("gone for other members; in the Disabled tab", (await found()) === 404 && (await has("disabled", M)));
  check("twice is refused", (await call(plain, "POST", `/admin/users/${M.userId}/disable`, { reason: "again" })).status === 409);
  await settle();
  check("the member gets the reason by email", (await emailsTo(M.email)).some((m) => m.text.includes("Asking members for money.")));
  check("activated: profile back, can log in", (await call(plain, "POST", `/admin/users/${M.userId}/activate`)).status === 200 && (await found()) === 200 && (await login(M.email)).status === 200);
  await settle();
  check("the member is emailed about that too", (await emailsTo(M.email)).length >= 2);
  await db.profile.update({ where: { userId: M.userId }, data: { status: "HIDDEN", hiddenReason: "Hidden by our team" } });
  await call(plain, "POST", `/admin/users/${M.userId}/disable`, { reason: "Second check" });
  await call(plain, "POST", `/admin/users/${M.userId}/activate`);
  check("a profile the team had hidden stays hidden after activating", (await db.profile.findUniqueOrThrow({ where: { userId: M.userId } })).status === "HIDDEN");
  await db.profile.update({ where: { userId: M.userId }, data: { status: "LIVE", hiddenReason: null } });
  check("an admin's account cannot be disabled here", (await call(plain, "POST", `/admin/users/${bossA.id}/disable`, { reason: "nope" })).status === 404);

  section("Bell");
  const bell = async (k: string) => (await call<Bell>(k, "GET", "/admin/notifications")).json.data.items;
  const count = async (k: string) => (await call<{ unread: number; urgent: number }>(k, "GET", "/admin/notifications/summary")).json.data;
  const c0 = await count(boss);
  const rep = await call(other, "POST", `/profiles/${M.profileCode}/report`, { reason: "FAKE_PROFILE", details: "Not real" });
  check("report", rep.status === 201, rep.text);
  const c1 = await count(boss);
  check("a report adds an urgent unread entry for every admin", c1.urgent === c0.urgent + 1 && (await count(plain)).urgent >= 1, JSON.stringify([c0, c1]));
  const top = (await bell(boss))[0]!;
  check("it is on top and links to that report", top.type === "ADMIN_REPORT" && top.link === `/admin/moderation?report=${M.profileCode}`, JSON.stringify(top));
  check("the link shows that member's report", (await page(boss, top.link)).text.includes(M.profileCode));
  await call(boss, "POST", "/admin/notifications/read", { ids: [top.id] });
  check("mark one as read: only your own", (await count(boss)).urgent === c0.urgent && (await count(plain)).urgent >= 1);
  await call(plain, "POST", "/admin/notifications/read", { all: true });
  check("mark all as read", (await count(plain)).unread === 0);
  check("the member does not get admin entries", (await db.notification.count({ where: { userId: { in: [M.userId, member.userId] }, type: { in: ["ADMIN_REPORT", "ADMIN_PAYMENT"] } } })) === 0);

  section("Dashboard");
  const dash = await call<{ funnel: Array<{ key: string; count: number }>; signups: unknown[] }>(plain, "GET", "/admin/dashboard");
  const counts = dash.json.data.funnel.map((x) => x.count);
  check("funnel: registered ≥ verified ≥ live", dash.json.data.funnel.map((x) => x.key).join() === "registered,verified,live,paid" && counts[0]! >= counts[1]! && counts[1]! >= counts[2]!, counts.join());
  const paidReal = await db.user.count({ where: { role: "USER", status: { not: "DELETED" }, emailVerifiedAt: { not: null }, orders: { some: { status: "PAID", isTest: false } } } });
  check("paid leaves out test payments", counts[3] === paidReal);
  for (const p of ["/admin", "/admin/photos", "/admin/notifications", "/admin/security", "/admin/log", "/admin/moderation", "/admin/payments"]) check(`page opens for an admin: ${p}`, (await page(plain, p)).status === 200);

  section("Downloads");
  const csv = await call(boss, "GET", "/admin/users/export", undefined, await f());
  const expected = await db.user.count({ where: { role: "USER", status: { not: "DELETED" } } });
  check("the download is a CSV with everyone", (csv.headers.get("content-type") ?? "").startsWith("text/csv") && (csv.text.match(/"NW\d{4,8}"/g) ?? []).length === expected, `expected ${expected}`);
  check("it has completeness, the email, and no secrets", csv.text.includes("Profile complete (%)") && csv.text.includes(member.email) && !/\$2[aby]\$|passwordHash/.test(csv.text));
  const one = await call(boss, "GET", `/admin/users/export?q=${member.profileCode}`, undefined, await f());
  check("filters apply to the download", (one.text.match(/"NW\d{4,8}"/g) ?? []).length === 1);
  await call(boss, "GET", "/admin/payments/export", undefined, await f());
  await call(boss, "GET", "/admin/memberships/export", undefined, await f());

  section("Action log");
  const log = await call<{ items: Array<{ action: string; adminEmail: string }> }>(boss, "GET", "/admin/log");
  check("a removed admin keeps their name in the log", (await db.adminAction.count({ where: { adminId: adminA.id, adminEmail: adminA.email } })) >= 1 && log.json.data.items.some((x) => x.adminEmail.includes(adminA.email)), JSON.stringify(log.json.data.items.map((x) => x.adminEmail)));
  const actions = new Set((await db.adminAction.findMany({ where: { createdAt: { gte: started } }, select: { action: true } })).map((x) => x.action));
  for (const a of ["TEAM_ADD", "TEAM_ROLE", "TEAM_DISABLE", "TEAM_ENABLE", "TEAM_REMOVE", "MEMBERS_EXPORT", "PAYMENTS_EXPORT", "MEMBERSHIPS_EXPORT", "MEMBER_VIEW", "MEMBER_DISABLE", "MEMBER_ACTIVATE", "NOTE_ADD"]) check(`logged: ${a}`, actions.has(a));
  for (const m of ["DELETE", "PATCH", "PUT", "POST"]) check(`the log cannot be changed (${m})`, (await call(boss, m, "/admin/log", m === "DELETE" ? undefined : {})).status === 405);
} finally {
  await db.adminNote.deleteMany({ where: { userId: { in: members } } });
  await removeMembers(members);
}
await finish("super admin");
