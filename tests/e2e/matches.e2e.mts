/**
 * Matches: accepted interests in /admin, the team's status / notes / CSV, "We're getting married!", success stories
 * with both members' consent, and matches that end. See helpers.mts for how to start the server.
 */
import sharp from "sharp";
import { BASE, adminSession, call, check, db, emailsTo, finish, fresh, grantPlan, loggedEmails, makeAdmin, makeMember, removeMembers, section, session, settle, type Member } from "./helpers.mjs";

interface Mine { engaged: boolean; iConfirmed: boolean; otherConfirmed: boolean; profileLive: boolean; story: null | { status: string; iConsent: boolean; otherConsents: boolean; published: boolean; hasPhoto: boolean; photoVersion: number } }
interface List { items: Array<{ id: string; status: string; endedReason: string | null; sender: { name: string; age: number; city: string; religion: string; profileCode: string; plan: unknown }; receiver: { profileCode: string } }>; total: number }

const CHAT_SECRET = "Our secret chat line 8841";
const STORY = "We met here in spring. Our families spoke the same week, and it felt like home from the first day.";

const kiran = await makeMember("match-m", "MALE");
const kavya = await makeMember("match-f", "FEMALE");
const other = await makeMember("match-m2", "MALE");
const lost = await makeMember("match-f2", "FEMALE");
const people = [kiran, kavya, other, lost];
const superA = await adminSession();
const staff = await makeAdmin("ADMIN").then((a) => a.cookie);
const [cKiran, cKavya, cOther, cLost] = (await Promise.all(people.map((p) => session(p.email)))) as [string, string, string, string];
const startedAt = new Date();

/** `from` sends, `to` accepts; returns the match id. */
async function match(from: Member, fromCookie: string, to: Member, toCookie: string): Promise<{ matchId: string; status: number }> {
  const sent = await call<{ id: string }>(fromCookie, "POST", "/interests", { profileCode: to.profileCode });
  const res = await call(toCookie, "POST", `/interests/${sent.json.data.id}/respond`, { decision: "ACCEPT" });
  const m = await db.memberMatch.findUnique({ where: { interestId: sent.json.data.id } });
  return { matchId: m?.id ?? "", status: res.status };
}
async function story(cookie: string, matchId: string, fields: Record<string, string>, photo?: Buffer) {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.set(k, v);
  if (photo) form.set("file", new Blob([new Uint8Array(photo)], { type: "image/jpeg" }), "us.jpg");
  const res = await fetch(`${BASE}/api/v1/me/matches/${matchId}/story`, { method: "POST", headers: { cookie }, body: form });
  return { status: res.status, json: (await res.json()) as { data: Mine; error: { fields?: Record<string, string> } | null } };
}
/** The dev server printed something this run (the interest emails, at least). */
const emailsPrinted = () => loggedEmails().length > 0;
const home = async () => (await fetch(`${BASE}/`)).text();

try {
  // Demo members never appear in public in production; these two stand in for real members.
  await db.user.updateMany({ where: { id: { in: [kiran.userId, kavya.userId] } }, data: { isDemo: false } });
  await grantPlan(kiran.userId, "GOLD");
  await grantPlan(other.userId, "GOLD");

  section("A match is an accepted interest");
  const sentOnly = await call<{ id: string }>(cKiran, "POST", "/interests", { profileCode: kavya.profileCode });
  check("no match while the interest waits", (await db.memberMatch.count({ where: { senderId: kiran.userId } })) === 0);
  const twice = await Promise.all([0, 1].map(() => call(cKavya, "POST", `/interests/${sentOnly.json.data.id}/respond`, { decision: "ACCEPT" })));
  check("accepted twice at once: one succeeds", twice.filter((r) => r.status === 200).length === 1, twice.map((r) => r.status).join());
  const row = await db.memberMatch.findUniqueOrThrow({ where: { interestId: sentOnly.json.data.id } });
  const id = row.id;
  check("exactly one match, status New", row.status === "NEW" && (await db.memberMatch.count({ where: { senderId: kiran.userId } })) === 1);
  await settle();
  const bell = await db.notification.findFirst({ where: { type: "ADMIN_NEW_MATCH", link: `/admin/matches/${id}` } });
  check("bell names both members with IDs", [kiran.profileCode, kavya.profileCode, "New match:"].every((t) => bell?.title.includes(t)), bell?.title);
  const second = await match(other, cOther, lost, cLost);
  check("second match created", second.status === 200 && second.matchId !== "");

  section("Access");
  for (const [m, p] of [["GET", "/admin/matches"], ["GET", `/admin/matches/${id}`], ["POST", `/admin/matches/${id}/status`], ["POST", `/admin/matches/${id}/notes`], ["POST", `/admin/matches/${id}/story`], ["GET", `/admin/matches/${id}/story/photo`], ["GET", "/admin/matches/export"], ["POST", "/admin/jobs/match-summary"]] as const) {
    const [anon, member] = await Promise.all([call(null, m, p, m === "POST" ? {} : undefined), call(cKiran, m, p, m === "POST" ? {} : undefined)]);
    check(`${m} ${p.replace(id, ":id")}: visitors 401, members 403`, anon.status === 401 && member.status === 403, `${anon.status} ${member.status}`);
  }
  check("another member cannot open the match", (await call(cOther, "GET", `/me/matches/${id}`)).status === 404);
  check("another member cannot confirm it", (await call(cOther, "POST", `/me/matches/${id}/married`)).status === 404);

  section("List, search and filters");
  const find = async (qs: string) => (await call<List>(staff, "GET", `/admin/matches?${qs}`)).json.data;
  const byCode = await find(`q=${kiran.profileCode}`);
  const s = byCode.items[0]?.sender;
  check("found by profile ID, with both members", byCode.total === 1 && byCode.items[0]?.id === id && byCode.items[0].receiver.profileCode === kavya.profileCode);
  check("shows name, age, city, religion and plan", s?.name === "Kiran Testmember" && s.age > 18 && s.city === "Hubballi-Dharwad" && s.religion === "Hindu" && s.plan !== null);
  check("found by the other member's name and ID", (await find(`q=Kavya+${kavya.profileCode}`)).total === 1);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  check("filters: city, religion, status, date", (await find(`q=${kiran.profileCode}&city=Hubballi&religion=Hindu&status=NEW&from=${today}&to=${today}`)).total === 1);
  check("other filter values leave it out", (await Promise.all(["city=Mysuru", "religion=Jain", "status=MARRIED", "to=2020-01-01"].map((x) => find(`q=${kiran.profileCode}&${x}`)))).every((r) => r.total === 0));

  section("Match page");
  const chat = await call(cKiran, "POST", `/conversations/${kavya.profileCode}/messages`, { body: CHAT_SECRET });
  if (chat.status >= 400) {
    const [userAId, userBId] = [kiran.userId, kavya.userId].sort() as [string, string];
    await db.conversation.create({ data: { userAId, userBId, startedById: kiran.userId, lastMessageAt: new Date(), messages: { create: { senderId: kiran.userId, body: CHAT_SECRET } } } });
  }
  const views = () => db.adminAction.count({ where: { action: "MATCH_VIEW", createdAt: { gte: startedAt }, targetLabel: { contains: kiran.profileCode } } });
  const detail = await call<{ chatStartedAt: string | null; sender: { email: string } }>(staff, "GET", `/admin/matches/${id}`);
  check("both contacts and full profiles", detail.text.includes(kiran.email) && detail.text.includes(kavya.email) && detail.text.includes("fullProfile"));
  check("chat started: yes, without any message", detail.json.data.chatStartedAt !== null && !detail.text.includes(CHAT_SECRET));
  check("opening is logged", (await views()) === 1);
  const page = await fetch(`${BASE}/admin/matches/${id}`, { headers: { cookie: staff } }).then((r) => r.text());
  check("page shows timeline and contacts, no chat message", page.includes("Chat started") && page.includes(kavya.email) && !page.includes(CHAT_SECRET));
  check("opening the page is logged too", (await views()) === 2, String(await views()));
  check("no password hash anywhere", !/\$2[aby]\$/.test(detail.text + page));

  section("Status, history and notes");
  check("admin sets Talking", (await call(staff, "POST", `/admin/matches/${id}/status`, { status: "TALKING", note: "Called the family" })).status === 200);
  check("same status again is refused", (await call(staff, "POST", `/admin/matches/${id}/status`, { status: "TALKING" })).status === 409);
  check("unknown status is refused", (await call(staff, "POST", `/admin/matches/${id}/status`, { status: "DIVORCED" })).status === 400);
  const event = await db.matchEvent.findFirst({ where: { matchId: id, toStatus: "TALKING" } });
  check("history keeps who, from, to and comment", event?.fromStatus === "NEW" && !!event.adminEmail && event.detail === "Called the family");
  check("note saved", (await call(staff, "POST", `/admin/matches/${id}/notes`, { body: "Private team note 77" })).status === 201);
  const own = await call<Mine>(cKiran, "GET", `/me/matches/${id}`);
  check("members never see notes or status", !own.text.includes("Private team note") && !own.text.includes("TALKING"));

  section("CSV export");
  check("needs a fresh code", (await call(superA, "GET", "/admin/matches/export")).status === 403);
  check("not for ADMIN, even with a code", (await call(staff, "GET", "/admin/matches/export", undefined, await fresh(staff))).status === 403);
  const csv = await call(superA, "GET", `/admin/matches/export?q=${kiran.profileCode}`, undefined, await fresh(superA));
  check("super admin downloads it", csv.status === 200 && csv.text.includes(kiran.profileCode) && csv.text.includes("Talking"), `${csv.status}`);
  check("export is logged", (await db.adminAction.count({ where: { action: "MATCHES_EXPORT", createdAt: { gte: startedAt } } })) === 1);

  section("We're getting married!");
  check("no story before that", (await story(cKiran, id, { text: STORY })).status === 409);
  const one = await call<Mine>(cKiran, "POST", `/me/matches/${id}/married`);
  check("one confirmation is not enough", one.json.data.iConfirmed && !one.json.data.engaged && (await db.memberMatch.findUniqueOrThrow({ where: { id } })).status === "TALKING");
  check("the other member is asked", (await db.notification.count({ where: { userId: kavya.userId, type: "MATCH_UPDATE" } })) === 1);
  check("can be taken back", (await call<Mine>(cKiran, "DELETE", `/me/matches/${id}/married`)).json.data.iConfirmed === false);
  const both = await Promise.all([call(cKiran, "POST", `/me/matches/${id}/married`), call(cKavya, "POST", `/me/matches/${id}/married`)]);
  check("both at the same moment: Engaged", both.every((r) => r.status === 200) && (await db.memberMatch.findUniqueOrThrow({ where: { id } })).status === "ENGAGED");
  await settle();
  const told = await db.notification.findMany({ where: { type: "ADMIN_ENGAGED", link: `/admin/matches/${id}` }, select: { user: { select: { role: true } } } });
  check("only super admins are told", told.length > 0 && told.every((n) => n.user.role === "SUPER_ADMIN"));
  check("cannot be taken back alone any more", (await call(cKiran, "DELETE", `/me/matches/${id}/married`)).status === 409);
  const wedding = await fetch(`${BASE}/account/wedding/${id}`, { headers: { cookie: cKiran } }).then((r) => r.text());
  check("offers to hide the profile", wedding.includes("Hide my profile"));
  check("hiding works for your own profile only", (await call(cKiran, "POST", "/me/profile/pause", { paused: true })).status === 200 && (await db.profile.findUniqueOrThrow({ where: { userId: kavya.userId } })).pausedAt === null);
  const herInterests = await fetch(`${BASE}/account/interests`, { headers: { cookie: cKavya } }).then((r) => r.text());
  check("the match stays reachable when the other profile is hidden", herInterests.includes(`/account/wedding/${id}`));

  section("Success story");
  const photo = await sharp({ create: { width: 900, height: 700, channels: 3, background: "#7a1f2b" } }).jpeg().withExif({ IFD0: { Copyright: "secret-exif" } }).toBuffer();
  check("phone numbers are refused", (await story(cKiran, id, { text: `${STORY} Call 9876543210` })).json.error?.fields?.text !== undefined);
  check("a file that is not a photo is refused", (await story(cKiran, id, { text: STORY }, Buffer.from("not a photo"))).status === 415);
  const saved = await story(cKiran, id, { text: STORY }, photo);
  check("saved without consent by default", saved.status === 200 && saved.json.data.story?.iConsent === false && saved.json.data.story.hasPhoto);
  const approve = () => call(staff, "POST", `/admin/matches/${id}/story`, { action: "APPROVE" });
  check("cannot be approved without consent", (await approve()).status === 409);
  const v1 = saved.json.data.story!.photoVersion;
  check("consent needs the tick", (await call(cKiran, "POST", `/me/matches/${id}/story/consent`, { consent: false, version: v1 })).status === 400);
  const c1 = await call<Mine>(cKiran, "POST", `/me/matches/${id}/story/consent`, { consent: true, version: v1 });
  check("one consent is not enough", c1.status === 200 && (await approve()).status === 409);
  check("consent to an older version is refused", (await call(cKavya, "POST", `/me/matches/${id}/story/consent`, { consent: true, version: v1 - 1 })).status === 409);
  const c2 = await call<Mine>(cKavya, "POST", `/me/matches/${id}/story/consent`, { consent: true, version: c1.json.data.story!.photoVersion });
  check("second consent", c2.json.data.story?.iConsent === true && c2.json.data.story.otherConsents);
  await settle();
  check("the team is told it is ready", (await db.notification.count({ where: { type: "ADMIN_STORY", link: { startsWith: `/admin/matches/${id}` } } })) > 0);
  const storyId = (await db.successStory.findUniqueOrThrow({ where: { matchId: id } })).id;
  const publicPhoto = () => fetch(`${BASE}/api/v1/public/stories/${storyId}/photo`);
  check("not public before approval", !(await home()).includes(STORY) && (await publicPhoto()).status === 404);
  check("photo: both members and admins only", (await call(cKavya, "GET", `/me/matches/${id}/story/photo`)).status === 200 && (await call(staff, "GET", `/admin/matches/${id}/story/photo`)).status === 200 && (await call(cOther, "GET", `/me/matches/${id}/story/photo`)).status === 404);
  check("approved", (await approve()).status === 200);
  const pub = await home();
  check("on the home page: first names only", pub.includes(STORY) && pub.includes("Kiran &amp; Kavya") && !pub.includes("Testmember") && !pub.includes(kiran.profileCode));
  const img = await publicPhoto();
  const bytes = Buffer.from(await img.arrayBuffer());
  check("public photo without EXIF", img.status === 200 && (await sharp(bytes).metadata()).exif === undefined);
  const edited = await story(cKavya, id, { text: `${STORY} And now we plan the wedding.`, consent: "yes" });
  check("an edit takes it down and asks again", edited.json.data.story?.status === "PENDING" && !edited.json.data.story.otherConsents && !(await home()).includes(STORY) && (await publicPhoto()).status === 404);
  await call(cKiran, "POST", `/me/matches/${id}/story/consent`, { consent: true, version: edited.json.data.story!.photoVersion });
  check("approved again", (await approve()).status === 200 && (await home()).includes("And now we plan the wedding."));
  check("either member withdraws", (await call<Mine>(cKiran, "DELETE", `/me/matches/${id}/story`)).json.data.story === null);
  check("gone at once: page, photo and record", !(await home()).includes(STORY) && (await publicPhoto()).status === 404 && (await db.successStory.count({ where: { matchId: id } })) === 0);

  section("Dashboard and daily email");
  const dash = await fetch(`${BASE}/admin`, { headers: { cookie: staff } }).then((r) => r.text());
  check("dashboard has the match cards", ["This week", "Engaged", "Married", "/admin/matches"].every((t) => dash.includes(t)));
  await db.memberMatch.updateMany({ where: { summaryAt: { gte: startedAt } }, data: { summaryAt: new Date(0) } });
  const before = emailsTo("support@nammawedding.com").length;
  const runs = await Promise.all([0, 1].map(() => call<{ matches: number }>(staff, "POST", "/admin/jobs/match-summary")));
  await settle();
  const sent = runs.reduce((n, r) => n + r.json.data.matches, 0);
  const waiting = await db.memberMatch.count({ where: { summaryAt: null } });
  check("one summary covers the new matches, sent once", (sent >= 2 && waiting === 0) || sent === 0, `${sent} sent, ${waiting} waiting`);
  // A production build does not print emails (it only sends them over SMTP), so this needs the dev server.
  if (emailsPrinted()) check("one email, not one per match", emailsTo("support@nammawedding.com").length - before === (sent ? 1 : 0), String(emailsTo("support@nammawedding.com").length - before));

  section("Ended matches");
  await story(cKiran, id, { text: STORY, consent: "yes" });
  check("blocking ends the match and removes the story", (await call(cKavya, "POST", "/blocks", { profileCode: kiran.profileCode })).status < 300 && (await db.memberMatch.findUniqueOrThrow({ where: { id } })).endedReason === "BLOCKED" && (await db.successStory.count({ where: { matchId: id } })) === 0);
  check("members cannot open it any more", (await call(cKiran, "GET", `/me/matches/${id}`)).status === 404);
  check("still listed for the team, as ended", (await find(`q=${kiran.profileCode}&status=ENDED`)).total === 1 && (await find(`q=${kiran.profileCode}&status=ENGAGED`)).total === 0);
  check("unblocking resumes it", (await call(cKavya, "DELETE", `/blocks/${kiran.profileCode}`)).status < 300 && (await db.memberMatch.findUniqueOrThrow({ where: { id } })).endedAt === null);
  check("deleting the account ends the match", (await call(cLost, "POST", "/me/delete", { password: "TestUser123", confirm: "DELETE" })).status < 300 && (await db.memberMatch.findUniqueOrThrow({ where: { id: second.matchId } })).endedReason === "ACCOUNT_DELETED");
} finally {
  await db.adminAction.deleteMany({ where: { createdAt: { gte: startedAt }, OR: people.map((p) => ({ targetLabel: { contains: p.profileCode } })) } });
  await db.notification.deleteMany({ where: { createdAt: { gte: startedAt }, type: { in: ["ADMIN_NEW_MATCH", "ADMIN_ENGAGED", "ADMIN_STORY"] } } });
  await removeMembers(people.map((p) => p.userId));
}
await finish("match");
