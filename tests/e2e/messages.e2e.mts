/**
 * Messages: who may start and reply, the contact-details filter for free members, unread counts and "seen",
 * new-message emails (at most one per conversation per hour, email setting respected), reporting a message,
 * blocking, and hidden profiles. See helpers.mts for how to start the server.
 *
 *   npm run test:e2e:messages
 */
import { call, check, clearPlans, db, demo, emailsTo, finish, grantPlan, resetSocial, section, session, settle, adminSession } from "./helpers.mjs";
import type { ChatMessage, ConversationSummary, Thread } from "../../src/server/services/message.service";

const A = await demo("test13@example.test"); // woman, free
const P = await demo("test14@example.test"); // man, paid
const B = await demo("test15@example.test"); // woman, free, not in the conversation
const M2 = await demo("test16@example.test"); // man, free
const ids = [A.userId, P.userId, B.userId, M2.userId];

await resetSocial(ids);
await clearPlans(ids);
await grantPlan(P.userId, "GOLD");

const a = await session(A.email);
const p = await session(P.email);
const b = await session(B.email);
const m2 = await session(M2.email);
const admin = await adminSession();

const say = (cookie: string, code: string, body: string) => call<ChatMessage>(cookie, "POST", `/conversations/${code}/messages`, { body });
const thread = (cookie: string, code: string, q = "") => call<Thread>(cookie, "GET", `/conversations/${code}${q}`);
const summary = async (cookie: string) => (await call<{ notifications: number; messages: number }>(cookie, "GET", "/notifications/summary")).json.data;

section("Only after an accepted interest");
check("logged out: 401", (await say("", A.profileCode, "Hello")).status === 401);
let r = await say(p, A.profileCode, "Namaskara");
check("paid member, no interest yet: refused (403)", r.status === 403, `${r.status} ${r.json.error?.message}`);
check("same gender: not found", (await say(b, A.profileCode, "Hi")).status === 404);
await call(p, "POST", "/interests", { profileCode: A.profileCode });
r = await say(p, A.profileCode, "Namaskara");
check("interest still pending: refused", r.status === 403);
const interest = await db.interest.findFirstOrThrow({ where: { senderId: P.userId, receiverId: A.userId } });
await call(a, "POST", `/interests/${interest.id}/respond`, { decision: "ACCEPT" });

section("A paid member starts the conversation");
r = await say(a, P.profileCode, "Hello!");
check("free member cannot start it (402)", r.status === 402 && r.json.error?.code === "PAYMENT_REQUIRED", `${r.status}`);
let t = await thread(a, P.profileCode);
check("free member's thread says why", t.json.data.cannotSend?.reason === "PAID_TO_START" && t.json.data.contactFilter === true);
r = await say(p, A.profileCode, "Namaskara Ananya, I liked your profile.");
check("paid member starts it (201)", r.status === 201 && r.json.data.fromMe === true, `${r.status} ${r.json.error?.message}`);
r = await say(p, A.profileCode, "My number is 98765 43210, call any time.");
check("paid member may share a phone number", r.status === 201);
await settle();

section("Unread counts, notifications, read and seen");
let s = await summary(a);
check("A has 2 unread messages", s.messages === 2, JSON.stringify(s));
const notes = await db.notification.findMany({ where: { userId: A.userId, type: "NEW_MESSAGE" } });
check("one bell line for the conversation (not one per message)", notes.length === 1, String(notes.length));
const list = await call<ConversationSummary[]>(a, "GET", "/conversations");
check("conversation list: 1 item, 2 unread, last message shown", list.json.data.length === 1 && list.json.data[0]?.unread === 2 && /98765/.test(list.json.data[0]?.lastMessage?.body ?? ""));
t = await thread(p, A.profileCode, "?read=0");
check("before A reads: P's messages not seen", t.json.data.messages.every((m) => !m.seen));
t = await thread(a, P.profileCode);
check("A opens it: both messages, now A can reply", t.json.data.messages.length === 2 && t.json.data.cannotSend === null);
s = await summary(a);
check("…unread count back to 0 and the bell line read", s.messages === 0 && (await db.notification.count({ where: { userId: A.userId, type: "NEW_MESSAGE", readAt: null } })) === 0);
t = await thread(p, A.profileCode);
check("P sees 'seen' on both messages", t.json.data.messages.length === 2 && t.json.data.messages.every((m) => m.fromMe && m.seen), JSON.stringify(t.json.data.messages.map((m) => m.seen)));
const since = t.json.data.messages[1]!.createdAt;
t = await thread(p, A.profileCode, `?after=${encodeURIComponent(since)}`);
check("polling with ?after returns only the newest", t.json.data.messages.length === 1);
check("bad cursor: 400", (await thread(p, A.profileCode, "?after=yesterday")).status === 400);

section("Free members: replies allowed, contact details refused");
r = await say(a, P.profileCode, "Namaskara! Thank you, my family would like to talk.");
check("free member replies (201)", r.status === 201);
for (const [text, label] of [
  ["Call me on 98450 12345", "phone number"],
  ["mail me at ananya at gmail dot com", "spelled-out email"],
  ["ananya.rao@gmail.com", "email"],
  ["my insta @ananya_k", "social media ID"],
  ["see www.ananya.in", "website"],
] as const) {
  r = await say(a, P.profileCode, text);
  check(`free member, ${label}: refused`, r.status === 400 && /Please remove/.test(r.json.error?.fields?.body ?? ""), `${r.status} ${r.json.error?.message}`);
}
r = await say(a, P.profileCode, "I studied B.Com from 2014-2017 and work in Hubballi.");
check("ordinary text with years and B.Com is fine", r.status === 201);
check("empty message: 400", (await say(a, P.profileCode, "   ")).status === 400);
check("over 1000 characters: 400", (await say(a, P.profileCode, "a".repeat(1001))).status === 400);

section("New-message emails: one per conversation per hour, setting respected");
await settle(800);
check("A got exactly one new-message email for two messages", emailsTo(A.email, /New message from/).length === 1, String(emailsTo(A.email, /New message from/).length));
check("the email never contains the message text", !emailsTo(A.email, /New message from/).some((e) => /98765|I liked your profile/.test(e.text)));
const conv = await db.conversation.findFirstOrThrow({ where: { OR: [{ userAId: A.userId }, { userBId: A.userId }] } });
const aSide = conv.userAId === A.userId ? "a" : "b";
const longAgo = new Date(Date.now() - 2 * 3_600_000);
const stale = aSide === "a" ? { aEmailedAt: longAgo, aLastReadAt: longAgo } : { bEmailedAt: longAgo, bLastReadAt: longAgo };
await db.conversation.update({ where: { id: conv.id }, data: stale });
await call(a, "PATCH", "/me/settings/email", { emailNewMessage: false });
await say(p, A.profileCode, "Are you free on Sunday?");
await settle(800);
check("email setting off: no email", emailsTo(A.email, /New message from/).length === 1);
await call(a, "PATCH", "/me/settings/email", { emailNewMessage: true });
await db.conversation.update({ where: { id: conv.id }, data: stale });
await say(p, A.profileCode, "Sunday 11 am works for us.");
await settle(800);
check("setting on and an hour passed: emailed again", emailsTo(A.email, /New message from/).length === 2);

section("Report a message");
t = await thread(a, P.profileCode);
const theirs = t.json.data.messages.find((m) => !m.fromMe)!;
const mine = t.json.data.messages.find((m) => m.fromMe)!;
check("reason required", (await call(a, "POST", `/messages/${theirs.id}/report`, {})).status === 400);
r = await call(a, "POST", `/messages/${theirs.id}/report`, { reason: "SCAM", details: "Asked to call outside the site" });
check("report a received message (201)", r.status === 201, `${r.status} ${r.json.error?.message}`);
check("same message again: 409", (await call(a, "POST", `/messages/${theirs.id}/report`, { reason: "ABUSIVE" })).status === 409);
check("own message: not found", (await call(a, "POST", `/messages/${mine.id}/report`, { reason: "ABUSIVE" })).status === 404);
check("someone outside the conversation: not found", (await call(b, "POST", `/messages/${theirs.id}/report`, { reason: "ABUSIVE" })).status === 404);
const queue = await call<Array<{ profile: { profileCode: string }; reports: Array<{ messageText: string | null }> }>>(admin, "GET", "/admin/reports");
const entry = queue.json.data.find((x) => x.profile.profileCode === P.profileCode);
check("admin queue shows the message text", entry?.reports.some((x) => x.messageText === theirs.body) === true);

section("Privacy between conversations");
t = await thread(m2, A.profileCode);
check("another man sees no messages of this conversation", t.status === 200 && t.json.data.messages.length === 0 && t.json.data.started === false);
check("…and cannot write (not connected)", (await say(m2, A.profileCode, "Hi")).status === 403);

section("Hidden for a while, and blocking");
await call(a, "POST", "/me/profile/pause", { paused: true });
check("A hid her profile: P cannot message her (404)", (await say(p, A.profileCode, "Hello?")).status === 404);
r = await say(a, P.profileCode, "Hello");
check("…and A cannot send while hidden (403)", r.status === 403 && /hidden/i.test(r.json.error?.message ?? ""));
await call(a, "POST", "/me/profile/pause", { paused: false });
r = await call(a, "POST", "/blocks", { profileCode: P.profileCode });
check("A blocks P", r.status === 200);
check("P can no longer open A's profile", (await call(p, "GET", `/profiles/${A.profileCode}`)).status === 404);
check("P cannot message A", (await say(p, A.profileCode, "Hello?")).status === 404);
check("A cannot message P either", (await say(a, P.profileCode, "Hello")).status === 404);
const pList = await call<ConversationSummary[]>(p, "GET", "/conversations");
check("P's list keeps the conversation, marked unavailable", pList.json.data[0]?.card === null);
const blocked = await call<Array<{ profileCode: string }>>(a, "GET", "/blocks");
check("A's blocked list shows P", blocked.json.data.some((x) => x.profileCode === P.profileCode));
await call(a, "DELETE", `/blocks/${P.profileCode}`);
check("unblock: P can message again", (await say(p, A.profileCode, "Glad we can talk again.")).status === 201);

section("After the plan ends");
await db.subscription.updateMany({ where: { userId: P.userId }, data: { endsAt: new Date(Date.now() - 60_000) } });
r = await say(p, A.profileCode, "Call 98765 43210");
check("P, now free: phone number refused", r.status === 400);
check("…but P can still reply in a started conversation", (await say(p, A.profileCode, "Talk soon.")).status === 201);

await resetSocial(ids);
await clearPlans(ids);
await finish("messages");
