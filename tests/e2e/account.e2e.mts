/**
 * Account settings: change password, change email (code to the new address), hide the profile for a while,
 * download my data, delete my account (anonymised, out of search, signed out), and the new member pages.
 * Uses throwaway members only. See helpers.mts for how to start the server.
 *
 *   npm run test:e2e:account
 */
import { BASE, call, check, db, demo, emailsTo, finish, grantPlan, lastCode, login, makeMember, removeMembers, resetSocial, section, session, settle } from "./helpers.mjs";
import type { ProfilePage } from "../../src/server/services/search.service";

const extra: string[] = [];
const me = await makeMember("acct", "FEMALE");
const he = await makeMember("acctm", "MALE");
extra.push(me.userId, he.userId);

try {
  let c = await session(me.email);
  const h = await session(he.email);
  await grantPlan(he.userId, "GOLD");

  section("Member pages open (logged in) and redirect (logged out)");
  for (const path of ["/account/messages", "/account/notifications", "/account/visitors", "/account/settings", "/account"]) {
    const res = await fetch(`${BASE}${path}`, { headers: { cookie: c }, redirect: "manual" });
    const html = await res.text();
    check(`${path}: 200`, res.status === 200 && !/Application error|Unhandled Runtime Error/.test(html), String(res.status));
    const anon = await fetch(`${BASE}${path}`, { redirect: "manual" });
    check(`${path} logged out: sent to login`, anon.status >= 300 && anon.status < 400 || /\/login/.test(await anon.text()), String(anon.status));
  }
  const settingsHtml = await (await fetch(`${BASE}/account/settings`, { headers: { cookie: c } })).text();
  check("settings page never prints the password hash", !/\$2[aby]\$/.test(settingsHtml));

  section("Change password");
  check("wrong current password: refused", (await call(c, "POST", "/me/password", { currentPassword: "Nope12345", newPassword: "NewPass123" })).status === 400);
  check("weak new password: refused", (await call(c, "POST", "/me/password", { currentPassword: "TestUser123", newPassword: "short" })).status === 400);
  check("same as before: refused", (await call(c, "POST", "/me/password", { currentPassword: "TestUser123", newPassword: "TestUser123" })).status === 400);
  const other = c; // a second "device"
  const res = await fetch(`${BASE}/api/v1/me/password`, {
    method: "POST",
    headers: { cookie: c, "content-type": "application/json" },
    body: JSON.stringify({ currentPassword: "TestUser123", newPassword: "NewPass123" }),
  });
  check("changed (200), with a fresh session cookie", res.status === 200 && Boolean(res.headers.get("set-cookie")));
  c = res.headers.get("set-cookie")!.split(";")[0]!;
  check("this device stays signed in", (await call(c, "GET", "/me/settings/email")).status === 200);
  check("the old session is signed out", (await call(other, "GET", "/me/settings/email")).status === 401);
  check("old password no longer works", (await login(me.email)).status === 401);
  check("new password works", (await login(me.email, "NewPass123")).status === 200);
  await settle();
  check("an email tells the member", emailsTo(me.email, /password was changed/).length === 1);

  section("Change email (code to the new address)");
  const newEmail = me.email.replace("@", "-new@");
  check("taken address: refused", (await call(c, "POST", "/me/email/send-code", { newEmail: he.email, password: "NewPass123" })).status === 409);
  check("wrong password: refused", (await call(c, "POST", "/me/email/send-code", { newEmail, password: "TestUser123" })).status === 400);
  const r = await call<{ sentTo: string }>(c, "POST", "/me/email/send-code", { newEmail, password: "NewPass123" });
  check("code sent to the new address", r.status === 200 && r.json.data.sentTo === newEmail);
  await settle();
  const code = lastCode(newEmail);
  check("…the code arrives there", Boolean(code));
  check("wrong code: refused", (await call(c, "POST", "/me/email/verify", { code: code === "000000" ? "111111" : "000000" })).status === 400);
  const verified = await call<{ email: string }>(c, "POST", "/me/email/verify", { code });
  check("right code: email changed", verified.status === 200 && verified.json.data.email === newEmail);
  check("used code cannot be reused", (await call(c, "POST", "/me/email/verify", { code })).status === 400);
  await settle();
  check("the old address is told", emailsTo(me.email, /email address was changed/).length === 1);
  check("log in with the new email", (await login(newEmail, "NewPass123")).status === 200);
  check("the old email no longer logs in", (await login(me.email, "NewPass123")).status === 401);
  me.email = newEmail;

  section("Hide my profile for a while");
  const inSearch = async () => {
    const all: string[] = [];
    for (let p = 1; p <= 5; p++) {
      const page = await call<ProfilePage>(h, "GET", `/search?page=${p}`);
      all.push(...page.json.data.items.map((x) => x.profileCode));
      if (p >= page.json.data.pageCount) break;
    }
    return all.includes(me.profileCode);
  };
  await grantPlan(me.userId, "GOLD"); // so the interest check below reaches the hidden-profile rule
  check("visible in search before", await inSearch());
  const hid = await call<{ paused: boolean }>(c, "POST", "/me/profile/pause", { paused: true });
  check("hide", hid.status === 200 && hid.json.data.paused === true);
  check("…gone from search", !(await inSearch()));
  check("…profile page not found for others", (await call(h, "GET", `/profiles/${me.profileCode}`)).status === 404);
  check("…cannot send interests while hidden", (await call(c, "POST", "/interests", { profileCode: he.profileCode })).status === 403);
  check("bad body refused", (await call(c, "POST", "/me/profile/pause", { paused: "yes" })).status === 400);
  await call(c, "POST", "/me/profile/pause", { paused: false });
  check("show again: back in search", await inSearch());

  section("Download my data");
  await call(h, "POST", "/interests", { profileCode: me.profileCode });
  const exp = await fetch(`${BASE}/api/v1/me/export`, { headers: { cookie: c } });
  const body = await exp.text();
  check("JSON attachment", exp.status === 200 && /attachment; filename="nammawedding-my-data-/.test(exp.headers.get("content-disposition") ?? ""));
  const data = JSON.parse(body) as Record<string, unknown>;
  check("has account, profile and interests", ["account", "profile", "interests"].every((k) => k in data), Object.keys(data).join(","));
  check("holds my email, never another member's email or any password hash", body.includes(newEmail) && !body.includes(he.email) && !/\$2[aby]\$/.test(body));
  check("logged out: 401", (await call(null, "GET", "/me/export")).status === 401);

  section("Delete my account");
  const showcase = await demo("test01@example.test"); // only to check nothing else is touched
  check("wrong password: refused", (await call(c, "POST", "/me/delete", { password: "Nope12345", confirm: "DELETE" })).status === 400);
  check("without typing DELETE: refused", (await call(c, "POST", "/me/delete", { password: "NewPass123", confirm: "yes" })).status === 400);
  const del = await call<{ deleted: boolean }>(c, "POST", "/me/delete", { password: "NewPass123", confirm: "DELETE" });
  check("deleted", del.status === 200 && del.json.data.deleted === true, del.text);
  check("…session ended", (await call(c, "GET", "/me/settings/email")).status === 401);
  check("…cannot log in", (await login(newEmail, "NewPass123")).status === 401);
  check("…gone from search", !(await inSearch()));
  const u = await db.user.findUniqueOrThrow({ where: { id: me.userId }, include: { profile: true } });
  check("…status DELETED, email and phone replaced", u.status === "DELETED" && u.email.endsWith("@deleted.nammawedding.invalid") && u.phone === null);
  check("…name and personal details anonymised", u.profile?.firstName === "Deleted" && u.profile.lastName === "member" && u.profile.aboutMe === null);
  check("…membership ended", (await db.subscription.count({ where: { userId: me.userId, status: "ACTIVE" } })) === 0);
  check("…pending interests withdrawn", (await db.interest.count({ where: { receiverId: me.userId, status: "PENDING" } })) === 0);
  await settle();
  check("…a goodbye email to the old address", emailsTo(newEmail, /account has been deleted/).length === 1);
  check("the address can register again", (await db.user.count({ where: { email: newEmail } })) === 0);
  check("other members untouched", (await db.user.findUniqueOrThrow({ where: { id: showcase.userId } })).status === "ACTIVE");
} finally {
  await resetSocial(extra);
  await removeMembers(extra);
}
await finish("account");
