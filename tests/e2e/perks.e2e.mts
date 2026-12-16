/**
 * Notifications (bell + emails, email settings), "Who viewed my profile", plan perks (featured profiles, open
 * contact, private browsing, accepted matches not using contact views) and the membership lifecycle (7-day
 * reminder, expiry, renewing vs upgrading). See helpers.mts for how to start the server.
 *
 *   npm run test:e2e:perks
 */
import {
  adminSession, call, check, clearPlans, db, demo, emailsTo, finish, grantPlan, makeMember, removeMembers, resetSocial, section, session, settle,
} from "./helpers.mjs";
import type { NotificationItem } from "../../src/server/services/notification.service";
import type { Visitors } from "../../src/server/services/visitor.service";
import type { ProfilePage } from "../../src/server/services/search.service";
import type { Membership } from "../../src/server/services/profile.service";

const W = await demo("test17@example.test"); // woman
const M = await demo("test18@example.test"); // man
const W2 = await demo("test19@example.test"); // woman
const M2 = await demo("test20@example.test"); // man
const ids = [W.userId, M.userId, W2.userId, M2.userId];
const extra: string[] = [];

await resetSocial(ids);
await clearPlans(ids);
const w = await session(W.email);
const m = await session(M.email);
const w2 = await session(W2.email);
const m2 = await session(M2.email);
const admin = await adminSession();

const bell = async (cookie: string) => (await call<{ items: NotificationItem[]; nextBefore: string | null }>(cookie, "GET", "/notifications")).json.data.items;
const counts = async (cookie: string) => (await call<{ notifications: number; messages: number }>(cookie, "GET", "/notifications/summary")).json.data;
const membership = async (cookie: string) => (await call<(Membership & { contactViewsLeft: number }) | null>(cookie, "GET", "/me/membership")).json.data;
const DAY = 86_400_000;

try {
  // ─── Notifications ─────────────────────────────────────────
  section("Interest notifications: bell and email, each email type can be turned off");
  await grantPlan(M.userId, "GOLD");
  await grantPlan(M2.userId, "GOLD");
  check("logged out: 401", (await call(null, "GET", "/notifications")).status === 401);
  await call(m, "POST", "/interests", { profileCode: W.profileCode });
  await settle();
  let items = await bell(w);
  check("W's bell: interest received", items[0]?.type === "INTEREST_RECEIVED" && items[0]?.read === false && items[0]?.link === "/account/interests");
  check("…unread count 1", (await counts(w)).notifications === 1);
  check("…and an email", emailsTo(W.email, new RegExp(`${M.profileCode}\\) is interested`)).length === 1);
  const interest = await db.interest.findFirstOrThrow({ where: { senderId: M.userId, receiverId: W.userId } });
  await call(w, "POST", `/interests/${interest.id}/respond`, { decision: "ACCEPT" });
  await settle();
  items = await bell(m);
  check("M's bell: interest accepted", items.some((n) => n.type === "INTEREST_ACCEPTED" && n.link === `/profile/${W.profileCode}`));
  check("…and an email", emailsTo(M.email, new RegExp(`${W.profileCode}\\) accepted your interest`)).length === 1);

  check("settings: unknown key refused", (await call(w2, "PATCH", "/me/settings/email", { emailSpam: false })).status === 400);
  check("settings: empty body refused", (await call(w2, "PATCH", "/me/settings/email", {})).status === 400);
  const set = await call<Record<string, boolean>>(w2, "PATCH", "/me/settings/email", { emailInterestReceived: false });
  check("settings: turn interest emails off", set.status === 200 && set.json.data.emailInterestReceived === false && set.json.data.emailNewMessage === true);
  await call(m2, "POST", "/interests", { profileCode: W2.profileCode });
  await settle();
  check("…W2 still gets the bell line", (await bell(w2)).some((n) => n.type === "INTEREST_RECEIVED"));
  check("…but no email", emailsTo(W2.email, /is interested in your profile/).length === 0);

  const ws = await bell(w);
  check("mark one read", (await call(w, "POST", "/notifications/read", { ids: [ws[0]!.id] })).status === 200 && (await counts(w)).notifications === 0);
  check("cannot mark another member's", (await call(m, "POST", "/notifications/read", { ids: [ws[0]!.id] })).status === 200 && (await bell(w))[0]!.read === true);
  await call(w2, "POST", "/notifications/read", { all: true });
  check("mark all read", (await counts(w2)).notifications === 0);
  check("bad body refused", (await call(w2, "POST", "/notifications/read", { ids: [] })).status === 400);

  // ─── Who viewed my profile ─────────────────────────────────
  section("Who viewed my profile");
  await resetSocial(ids);
  await call(m, "GET", `/profiles/${W.profileCode}`);
  await call(m2, "GET", `/profiles/${W.profileCode}`);
  await settle();
  let v = await call<Visitors>(w, "GET", "/me/visitors");
  check("free member: count only, no names", v.json.data.count === 2 && v.json.data.isPaid === false && v.json.data.items === null);
  check("…and the response holds no profile IDs", !v.text.includes(M.profileCode) && !v.text.includes(M2.profileCode));
  check("free member gets no 'viewed you' notification", !(await bell(w)).some((n) => n.type === "PROFILE_VIEWED"));
  const wSub = await grantPlan(W.userId, "GOLD");
  v = await call<Visitors>(w, "GET", "/me/visitors");
  check("paid member: the list", v.json.data.isPaid && v.json.data.items?.length === 2 && v.json.data.items.some((i) => i.card.profileCode === M.profileCode));
  await db.profileVisit.updateMany({ where: { viewedId: W.userId }, data: { lastViewedAt: new Date(Date.now() - 2 * DAY) } });
  await call(m, "GET", `/profiles/${W.profileCode}`);
  await settle(700);
  items = await bell(w);
  check("paid member: 'viewed your profile' in the bell", items.some((n) => n.type === "PROFILE_VIEWED" && n.title.includes(M.profileCode)));
  check("…and one email", emailsTo(W.email, /viewed your profile/).length === 1);
  await call(m, "GET", `/profiles/${W.profileCode}`);
  await settle();
  check("viewing again the same day: no second line", (await bell(w)).filter((n) => n.type === "PROFILE_VIEWED").length === 1);
  const visit = await db.profileVisit.findFirstOrThrow({ where: { viewerId: M.userId, viewedId: W.userId } });
  check("visits are counted", visit.visits === 3, String(visit.visits));
  await call(m2, "POST", "/blocks", { profileCode: W.profileCode });
  v = await call<Visitors>(w, "GET", "/me/visitors");
  check("a member who blocked her drops out of the list", v.json.data.count === 1 && !v.text.includes(M2.profileCode));
  await call(m2, "DELETE", `/blocks/${W.profileCode}`);

  section("Private browsing: visits not recorded");
  await clearPlans([M2.userId]);
  await grantPlan(M2.userId, "PLATINUM_PRIVATE");
  await call(m2, "GET", `/profiles/${W2.profileCode}`);
  await settle();
  check("no visit recorded", (await db.profileVisit.count({ where: { viewerId: M2.userId, viewedId: W2.userId } })) === 0);
  await call(m, "GET", `/profiles/${W2.profileCode}`);
  await settle(); // visits are recorded without holding up the page
  check("an ordinary plan's visit is recorded", (await db.profileVisit.count({ where: { viewerId: M.userId, viewedId: W2.userId } })) === 1);

  // ─── Featured profiles ─────────────────────────────────────
  section("Featured profiles come first, with a badge");
  await clearPlans([W2.userId]);
  await grantPlan(W2.userId, "DIAMOND_PLUS");
  const search = await call<ProfilePage>(m, "GET", "/search");
  const first = search.json.data.items[0];
  check("search: the featured member is first", first?.profileCode === W2.profileCode && first.highlighted === true, first?.profileCode);
  check("…only she is marked", search.json.data.items.filter((c) => c.highlighted).length === 1);
  const p2 = await call<ProfilePage>(m, "GET", "/search?page=2");
  check("…not repeated on page 2", !p2.json.data.items.some((c) => c.profileCode === W2.profileCode));
  const pageCodes = [...search.json.data.items, ...p2.json.data.items].map((c) => c.profileCode);
  check("…pages do not overlap", new Set(pageCodes).size === pageCodes.length);
  const matches = await call<ProfilePage>(m, "GET", "/matches");
  const fm = matches.json.data.items.findIndex((c) => c.profileCode === W2.profileCode);
  check("matches: featured member first when she matches", fm <= 0 && (fm === -1 || matches.json.data.items[0]!.highlighted));
  await db.subscription.updateMany({ where: { userId: W2.userId }, data: { endsAt: new Date(Date.now() - 1000) } });
  const after = await call<ProfilePage>(m, "GET", "/search");
  check("plan ended: no longer featured", !after.json.data.items.some((c) => c.highlighted));

  // ─── Open contact and accepted matches ─────────────────────
  section("Open contact (letMatchesContact) and accepted matches (unlimitedForAccepted)");
  await clearPlans([W2.userId, M.userId]);
  const free = await makeMember("freeman", "MALE");
  extra.push(free.userId);
  const f = await session(free.email);
  let r = await call(f, "POST", `/profiles/${W2.profileCode}/contact`);
  check("free member, ordinary profile: 402", r.status === 402);
  await grantPlan(W2.userId, "DIAMOND_PLUS");
  const view = await call<{ contact: { state: string; why?: string } }>(f, "GET", `/profiles/${W2.profileCode}`);
  check("free member sees 'available, free' on an open-contact profile", view.json.data.contact.state === "AVAILABLE" && view.json.data.contact.why === "OPEN_CONTACT");
  r = await call<{ contact: { email: string }; charged: boolean }>(f, "POST", `/profiles/${W2.profileCode}/contact`);
  check("…and can see the contact", r.status === 200 && (r.json.data as { contact: { email: string } }).contact.email === W2.email);
  await db.profile.update({ where: { id: free.profileId }, data: { pausedAt: new Date() } });
  await db.contactView.deleteMany({ where: { viewerId: free.userId } });
  check("…but not while his own profile is hidden", (await call(f, "POST", `/profiles/${W2.profileCode}/contact`)).status === 403);

  const gold = await grantPlan(M.userId, "GOLD"); // no unlimitedForAccepted
  await call(m, "POST", "/interests", { profileCode: W.profileCode });
  const again = await db.interest.findFirstOrThrow({ where: { senderId: M.userId, receiverId: W.userId } });
  await call(w, "POST", `/interests/${again.id}/respond`, { decision: "ACCEPT" });
  await call(m, "POST", `/profiles/${W.profileCode}/contact`); // accepted earlier
  let sub = await db.subscription.findUniqueOrThrow({ where: { id: gold } });
  check("Gold: an accepted match still uses a view", sub.contactViewsUsed === 1);
  await call(m, "POST", `/profiles/${W.profileCode}/contact`);
  sub = await db.subscription.findUniqueOrThrow({ where: { id: gold } });
  check("…viewing the same contact again is free", sub.contactViewsUsed === 1);
  check("…dashboard counter shows it", (await membership(m))?.contactViewsUsed === 1 && (await membership(m))?.contactViewsLeft === sub.contactViewLimit - 1);
  await clearPlans([M.userId]);
  const plus = await grantPlan(M.userId, "GOLD_PLUS");
  await call(m, "POST", `/profiles/${W.profileCode}/contact`);
  sub = await db.subscription.findUniqueOrThrow({ where: { id: plus } });
  check("Gold Plus: an accepted match does not use a view", sub.contactViewsUsed === 0);
  const other = await demo("test21@example.test");
  await call(m, "POST", `/profiles/${other.profileCode}/contact`);
  sub = await db.subscription.findUniqueOrThrow({ where: { id: plus } });
  check("…anyone else does", sub.contactViewsUsed === 1);
  await db.subscription.update({ where: { id: plus }, data: { contactViewsUsed: sub.contactViewLimit } });
  r = await call(m, "POST", `/profiles/${(await demo("test23@example.test")).profileCode}/contact`);
  check("limit reached: refused", r.status === 403 && r.json.error?.code === "CONTACT_LIMIT_REACHED");
  await db.contactView.deleteMany({ where: { viewerId: M.userId, viewedId: W.userId } });
  check("…accepted matches still free at the limit", (await call(m, "POST", `/profiles/${W.profileCode}/contact`)).status === 200);

  // ─── Membership lifecycle ──────────────────────────────────
  section("Reminder 7 days before, and expiry");
  await db.subscription.update({ where: { id: wSub }, data: { endsAt: new Date(Date.now() + 5 * DAY) } });
  check("job endpoint is admin-only", (await call(w, "POST", "/admin/jobs/membership")).status === 403);
  let job = await call<{ reminded: number; expired: number }>(admin, "POST", "/admin/jobs/membership");
  check("job runs", job.status === 200 && job.json.data.reminded >= 1, JSON.stringify(job.json.data));
  await settle();
  check("W: 'ends in 5 days' in the bell", (await bell(w)).some((n) => n.type === "MEMBERSHIP_EXPIRING"));
  check("…and by email", emailsTo(W.email, /membership ends/).length === 1);
  check("…dashboard data says 5 days left", (await membership(w))?.daysLeft === 5);
  await call(admin, "POST", "/admin/jobs/membership");
  await settle();
  check("only one reminder", emailsTo(W.email, /membership ends/).length === 1);
  await db.subscription.update({ where: { id: wSub }, data: { endsAt: new Date(Date.now() - 60_000) } });
  check("past its end date: already treated as free", (await membership(w)) === null);
  job = await call(admin, "POST", "/admin/jobs/membership");
  await settle();
  const ended = await db.subscription.findUniqueOrThrow({ where: { id: wSub } });
  check("job marks it EXPIRED", ended.status === "EXPIRED");
  check("…tells her once (bell + email)", (await bell(w)).some((n) => n.type === "MEMBERSHIP_EXPIRED") && emailsTo(W.email, /membership has ended/).length === 1);
  await call(admin, "POST", "/admin/jobs/membership");
  await settle();
  check("…and only once", emailsTo(W.email, /membership has ended/).length === 1);
  await call(w, "PATCH", "/me/settings/email", { emailMembership: false });
  const quiet = await grantPlan(W.userId, "GOLD", { days: 3 });
  await call(admin, "POST", "/admin/jobs/membership");
  await settle();
  check("membership emails off: bell only", (await db.subscription.findUniqueOrThrow({ where: { id: quiet } })).reminderSentAt !== null && emailsTo(W.email, /membership ends/).length === 1);
  await call(w, "PATCH", "/me/settings/email", { emailMembership: true });

  section("Renewing vs upgrading (test payments)");
  await clearPlans([W.userId]);
  const buy = async (cookie: string, planCode: string) => {
    const o = await call<{ orderId: string }>(cookie, "POST", "/orders", { planCode });
    if (o.status !== 201) throw new Error(`order ${planCode}: ${o.status} ${o.text}`);
    const pay = await call(cookie, "POST", `/payments/test/${o.json.data.orderId}`, { outcome: "SUCCESS" });
    if (pay.status !== 200) throw new Error(`pay ${planCode}: ${pay.status} ${pay.text}`);
    return db.subscription.findFirstOrThrow({ where: { orderId: o.json.data.orderId } });
  };
  const s1 = await buy(w, "GOLD");
  check("first plan starts now", Math.abs(s1.startsAt.getTime() - Date.now()) < 120_000);
  const s2 = await buy(w, "GOLD");
  check("renewing the same plan: starts when the first ends", s2.startsAt.getTime() === s1.endsAt.getTime());
  let mem = await membership(w);
  check("dashboard shows the queued renewal", mem?.next?.planName === "Gold" && mem.next.startsAt === s1.endsAt.toISOString());
  const s3 = await buy(w, "DIAMOND_PLUS");
  const old = await db.subscription.findUniqueOrThrow({ where: { id: s1.id } });
  check("upgrading: the new plan starts on payment", Math.abs(s3.startsAt.getTime() - Date.now()) < 120_000);
  check("…the running plan ends then (CANCELLED)", old.status === "CANCELLED" && old.endsAt.getTime() <= s3.startsAt.getTime() + 1000);
  const moved = await db.subscription.findUniqueOrThrow({ where: { id: s2.id } });
  check("…the queued renewal moves after the upgrade, same length", moved.startsAt.getTime() === s3.endsAt.getTime() && moved.endsAt.getTime() - moved.startsAt.getTime() === s2.endsAt.getTime() - s2.startsAt.getTime());
  mem = await membership(w);
  check("…perks follow the new plan", mem?.planName === "Diamond Plus" && mem.highlightProfile && mem.letMatchesContact);
} finally {
  await resetSocial(ids);
  await clearPlans(ids);
  await removeMembers(extra);
}
await finish("perks");
