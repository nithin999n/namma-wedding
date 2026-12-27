/**
 * Super admin: the role, the Team page, full member details and the member download (local only).
 *
 *   npm run dev
 *   BASE_URL=http://localhost:3000 npm run test:e2e:superadmin
 *
 * Needs `npm run db:seed` and the super admin from .env. Creates throwaway e2e-* logins and removes them at the end.
 */
import { BASE, adminSession, call, check, db, demo, finish, login, section, session } from "./helpers.mjs";

const started = new Date();
const PASSWORD = "Team-Pass-12345";
const EMAIL = `e2e-team-${Date.now()}@example.test`;
interface TeamRow { id: string; email: string; role: string; active: boolean }

const page = async (cookie: string, path: string) => {
  const res = await fetch(`${BASE}${path}`, { headers: { cookie }, redirect: "manual" });
  return { status: res.status, location: res.headers.get("location") ?? "", text: await res.text() };
};

try {
  const boss = await adminSession();
  const member = await demo("test13@example.test");
  const memberCookie = await session(member.email);
  const bossId = (await db.user.findUniqueOrThrow({ where: { email: process.env.ADMIN_EMAIL!.toLowerCase() }, select: { id: true, role: true } }));
  check("the admin from .env is a super admin", bossId.role === "SUPER_ADMIN", bossId.role);

  section("Adding an admin");
  const weak = await call(boss, "POST", "/admin/team", { email: EMAIL, password: "short", role: "ADMIN" });
  check("a short password is refused", weak.status === 400 && Boolean(weak.json.error?.fields?.password));
  const taken = await call(boss, "POST", "/admin/team", { email: member.email, password: PASSWORD, role: "ADMIN" });
  check("a member's email is refused", taken.status === 409);
  const added = await call<{ id: string }>(boss, "POST", "/admin/team", { email: EMAIL.toUpperCase(), password: PASSWORD, role: "ADMIN" });
  check("super admin adds an admin", added.status === 201, added.text);
  const id = added.json.data.id;
  const admin = await session(EMAIL, PASSWORD);
  const list = await call<{ items: TeamRow[] }>(boss, "GET", "/admin/team");
  check("the new admin is on the team list", list.json.data.items.some((t) => t.id === id && t.role === "ADMIN" && t.active));
  check("the team list has no password hashes", !/passwordHash|\$2[aby]\$/.test(list.text));

  section("What a normal admin, a member and a visitor cannot do");
  for (const [who, cookie, status] of [["admin", admin, 403], ["member", memberCookie, 403], ["visitor", null, 401]] as const) {
    check(`${who}: no team list`, (await call(cookie, "GET", "/admin/team")).status === status);
    check(`${who}: cannot add admins`, (await call(cookie, "POST", "/admin/team", { email: `x-${EMAIL}`, password: PASSWORD, role: "SUPER_ADMIN" })).status === status);
    check(`${who}: cannot promote`, (await call(cookie, "PATCH", `/admin/team/${id}`, { action: "make_super" })).status === status);
    check(`${who}: cannot download members`, (await call(cookie, "GET", "/admin/users/export")).status === status);
  }
  check("admin still has the member list", (await call(admin, "GET", "/admin/users")).status === 200);
  const plain = await call(admin, "GET", `/admin/users/${member.userId}`);
  check("admin's member details leave out the full profile", plain.status === 200 && !plain.text.includes("fullProfile") && !plain.text.includes("annualIncome"));

  section("Pages");
  const [bossTeam, adminTeam, bossMember, adminMember, bossList, adminList] = await Promise.all([
    page(boss, "/admin/team"), page(admin, "/admin/team"), page(boss, `/admin/users/${member.userId}`),
    page(admin, `/admin/users/${member.userId}`), page(boss, "/admin/users?kind=demo"), page(admin, "/admin/users?kind=demo"),
  ]);
  check("super admin opens /admin/team", bossTeam.status === 200 && bossTeam.text.includes(EMAIL));
  check("normal admin does not see the team", !adminTeam.text.includes("Actions logged") && !adminTeam.text.includes(process.env.ADMIN_EMAIL! + "</td>"));
  check("super admin sees Full details", bossMember.text.includes("Annual income") && bossMember.text.includes("Looking for"));
  check("normal admin does not", adminMember.status === 200 && !adminMember.text.includes("Annual income"));
  check("only the super admin gets the download button", bossList.text.includes("/admin/users/export") && !adminList.text.includes("/admin/users/export"));

  section("Filters and download");
  const total = async (q: string) => (await call<{ total: number }>(boss, "GET", `/admin/users?${q}`)).json.data.total;
  const [all, real, demoOnly, women, men, future] = await Promise.all(["", "kind=real", "kind=demo", "gender=FEMALE", "gender=MALE", "from=2099-01-01"].map(total));
  check("real + demo = everyone", real! + demoOnly! === all, `${real} + ${demoOnly} vs ${all}`);
  check("women + men = everyone", women! + men! === all, `${women} + ${men} vs ${all}`);
  check("nobody registered in the future", future === 0);
  check("a bad date is ignored, not an error", (await total("from=2026-13-45")) === all);
  const csv = await call(boss, "GET", "/admin/users/export");
  const expected = await db.user.count({ where: { role: "USER", status: { not: "DELETED" } } });
  check("the download is a CSV with everyone", (csv.headers.get("content-type") ?? "").startsWith("text/csv") && (csv.text.match(/"NW\d{4,8}"/g) ?? []).length === expected, `expected ${expected}`);
  check("it has the member's email and no secrets", csv.text.includes(member.email) && !/\$2[aby]\$|passwordHash/.test(csv.text));
  const oneCsv = await call(boss, "GET", `/admin/users/export?q=${member.profileCode}`);
  check("filters apply to the download", (oneCsv.text.match(/"NW\d{4,8}"/g) ?? []).length === 1);

  section("Changing the team");
  check("nobody changes their own access", (await call(boss, "PATCH", `/admin/team/${bossId.id}`, { action: "disable" })).status === 403);
  check("a member cannot be turned into an admin here", (await call(boss, "PATCH", `/admin/team/${member.userId}`, { action: "make_super" })).status === 404);
  check("promote", (await call(boss, "PATCH", `/admin/team/${id}`, { action: "make_super" })).status === 200);
  check("the promotion works straight away", (await call(admin, "GET", "/admin/team")).status === 200);
  check("demote", (await call(boss, "PATCH", `/admin/team/${id}`, { action: "make_admin" })).status === 200);
  check("the demotion works straight away", (await call(admin, "GET", "/admin/team")).status === 403);
  check("remove access", (await call(boss, "PATCH", `/admin/team/${id}`, { action: "disable" })).status === 200);
  check("they are logged out at once", (await call(admin, "GET", "/admin/dashboard")).status === 401);
  check("and cannot log in", (await login(EMAIL, PASSWORD)).code === "ACCOUNT_BLOCKED");
  check("restore access", (await call(boss, "PATCH", `/admin/team/${id}`, { action: "enable" })).status === 200 && (await login(EMAIL, PASSWORD)).status === 200);

  const log = await db.adminAction.findMany({ where: { adminId: bossId.id, createdAt: { gte: started } }, select: { action: true } });
  for (const a of ["TEAM_ADD", "TEAM_ROLE", "TEAM_DISABLE", "TEAM_ENABLE", "MEMBERS_EXPORT"]) check(`logged: ${a}`, log.some((l) => l.action === a));
} finally {
  // Only this run's rows: the throwaway login (always created with this run's unique email) and what it caused.
  const mine = await db.user.findMany({ where: { email: { endsWith: EMAIL } }, select: { id: true } });
  await db.adminAction.deleteMany({ where: { OR: [{ adminId: { in: mine.map((m) => m.id) } }, { targetLabel: EMAIL }, { action: "MEMBERS_EXPORT", createdAt: { gte: started } }] } });
  await db.user.deleteMany({ where: { id: { in: mine.map((m) => m.id) } } });
}
await finish("super admin");
