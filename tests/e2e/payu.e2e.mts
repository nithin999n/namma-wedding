/**
 * End-to-end PayU checks against a running app in PayU TEST mode (local only: it changes demo members' orders).
 *
 *   .env: PAYMENT_PROVIDER="payu", PAYU_MODE="test", PAYU_KEY / PAYU_SALT = PayU's test merchant
 *   npm run dev                      # in another terminal (SMTP_HOST empty is fine)
 *   npm run test:e2e:payu            # BASE_URL defaults to http://localhost:3000
 *
 * It plays PayU's part (signed surl/furl posts and webhooks, using the test salt) to prove that:
 * a tampered or merely "signed" browser return never activates a membership on its own (PayU's Verify
 * Payment API must agree), webhooks are hash-checked and idempotent, and wrong amounts are refused.
 * Paying for real on PayU's test page (UPI / cards) is a manual step: see TESTING.md.
 * Needs the demo data from `npm run db:seed` and the admin from .env.
 */
import "dotenv/config";
import { randomBytes } from "node:crypto";
import { db } from "../../src/server/db";
import { adminSession, removeTestAdmins } from "./test-admin.mjs";
import { payuRequestHash, payuResponseHash } from "../../src/server/providers/payment/payu-hash";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const KEY = process.env.PAYU_KEY ?? "";
const SALT = process.env.PAYU_SALT ?? "";
const EMAILS = { a: "test21@example.test", b: "test22@example.test" } as const;

if (process.env.NODE_ENV === "production" || /nammawedding\.com/.test(BASE)) {
  console.error("Refusing to run against production: this test changes the demo members' data.");
  process.exit(1);
}
if (process.env.PAYMENT_PROVIDER !== "payu" || process.env.PAYU_MODE !== "test" || !KEY || !SALT) {
  console.error('Set PAYMENT_PROVIDER="payu", PAYU_MODE="test", PAYU_KEY and PAYU_SALT (PayU test merchant) in .env first.');
  process.exit(1);
}

let failures = 0;
function check(label: string, cond: boolean, detail = "") {
  console.log(`${cond ? "PASS" : "FAIL"}  ${label}${detail ? `  — ${detail}` : ""}`);
  if (!cond) failures++;
}
const section = (t: string) => console.log(`\n── ${t}`);

// ─── Helpers ───────────────────────────────────────────────

const users = await db.user.findMany({ where: { email: { in: Object.values(EMAILS) } }, select: { id: true, email: true } });
const idOf = (email: string) => {
  const u = users.find((x) => x.email === email);
  if (!u) throw new Error(`Demo member ${email} is missing. Run npm run db:seed first.`);
  return u.id;
};
const U = { a: idOf(EMAILS.a), b: idOf(EMAILS.b) };
const E2E_PREFIX = "e2e";

async function cleanup() {
  const userIds = Object.values(U);
  await db.subscription.deleteMany({ where: { userId: { in: userIds } } });
  await db.payment.deleteMany({ where: { order: { userId: { in: userIds } } } });
  await db.order.deleteMany({ where: { userId: { in: userIds } } });
  await db.webhookEvent.deleteMany({ where: { provider: "payu", eventId: { startsWith: E2E_PREFIX } } });
  await db.rateLimit.deleteMany({ where: { OR: [{ key: { contains: "example.test" } }, { key: { contains: "198.51.100." } }] } });
}

let ip = 60;
async function login(email: string, password = "TestUser123"): Promise<string> {
  const res = await fetch(`${BASE}/api/v1/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": `198.51.100.${ip++}` },
    body: JSON.stringify({ email, password }),
  });
  const cookie = res.headers.get("set-cookie")?.split(";")[0];
  if (!cookie) throw new Error(`Could not log in as ${email} (${res.status})`);
  return cookie;
}

interface Started {
  orderId: string;
  checkoutUrl: string;
  form: { action: string; fields: Record<string, string> } | null;
}
async function startOrder(cookie: string, planCode = "GOLD"): Promise<Started> {
  const res = await fetch(`${BASE}/api/v1/orders`, {
    method: "POST",
    headers: { cookie, "content-type": "application/json" },
    body: JSON.stringify({ planCode }),
  });
  const json = (await res.json()) as { success: boolean; data: Started };
  if (!json.success) throw new Error(`Could not start an order (${res.status})`);
  return json.data;
}

/** What PayU posts back (surl/furl, or a payment webhook), signed with the test salt unless told otherwise. */
function payuPost(f: Record<string, string>, opts: { status: string; unmappedstatus?: string; amount?: string; mihpayid?: string; badHash?: boolean }) {
  const r: Record<string, string> = {
    mihpayid: opts.mihpayid ?? `${E2E_PREFIX}${randomBytes(6).toString("hex")}`,
    mode: "UPI",
    status: opts.status,
    unmappedstatus: opts.unmappedstatus ?? (opts.status === "success" ? "captured" : "failed"),
    key: f.key!,
    txnid: f.txnid!,
    amount: opts.amount ?? f.amount!,
    productinfo: f.productinfo!,
    firstname: f.firstname!,
    email: f.email!,
    udf1: "", udf2: "", udf3: "", udf4: "", udf5: "",
    error_Message: opts.status === "success" ? "No Error" : "Transaction failed at bank end",
    cardnum: "512345XXXXXX2346",
  };
  r.hash = opts.badHash ? "0".repeat(128) : payuResponseHash(r, SALT);
  return new URLSearchParams(r).toString();
}

async function browserReturn(body: string) {
  return fetch(`${BASE}/api/v1/payments/return/payu`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", origin: "https://test.payu.in" },
    body,
    redirect: "manual",
  });
}
async function webhook(body: string, type = "application/x-www-form-urlencoded") {
  const res = await fetch(`${BASE}/api/v1/payments/webhook/payu`, { method: "POST", headers: { "content-type": type }, body });
  return { status: res.status, json: (await res.json()) as { success: boolean; data: { duplicate: boolean; outcome?: string } } };
}
const orderRow = (id: string) =>
  db.order.findUniqueOrThrow({ where: { id }, select: { status: true, isTest: true, provider: true, providerOrderId: true, payments: true, subscription: true } });
const subsOf = (userId: string) => db.subscription.count({ where: { userId } });

// ─── Run ───────────────────────────────────────────────────

await cleanup();
const ca = await login(EMAILS.a);
const cb = await login(EMAILS.b);

section("Creating an order");
const o1 = await startOrder(ca);
const f1 = o1.form?.fields ?? {};
check("order returns a PayU form for test.payu.in", o1.form?.action === "https://test.payu.in/_payment", o1.form?.action);
check("txnid is our order ID", f1.txnid === o1.orderId);
check("amount is the plan price in rupees with 2 decimals", f1.amount === "1815.00", f1.amount);
check("surl and furl point at our return route", f1.surl === `${process.env.APP_URL}/api/v1/payments/return/payu` && f1.furl === f1.surl, f1.surl);
check("request hash matches PayU's formula", f1.hash === payuRequestHash({ key: KEY, txnid: f1.txnid!, amount: f1.amount!, productinfo: f1.productinfo!, firstname: f1.firstname!, email: f1.email! }, SALT));
check("the salt is never sent to the browser", !Object.values(f1).some((v) => v.includes(SALT)));
const r1 = await orderRow(o1.orderId);
check("order is stored as a PayU test order", r1.provider === "payu" && r1.isTest && r1.providerOrderId === o1.orderId);

section("Browser return (surl/furl) is never trusted on its own");
let res = await browserReturn(payuPost(f1, { status: "success", badHash: true }));
check("tampered success post: redirected to the order page", res.status === 303 && res.headers.get("location") === `${process.env.APP_URL}/checkout/${o1.orderId}`, `${res.status} ${res.headers.get("location")}`);
check("…and nothing is activated", (await orderRow(o1.orderId)).status === "CREATED" && (await subsOf(U.a)) === 0);

res = await browserReturn(payuPost(f1, { status: "success" }));
check("correctly signed success post, but PayU's verify API has no such payment: not activated", res.status === 303 && (await orderRow(o1.orderId)).status === "CREATED" && (await subsOf(U.a)) === 0);

res = await browserReturn(payuPost(f1, { status: "success", amount: "1.00" }));
check("success post with a changed amount: not activated", (await orderRow(o1.orderId)).status === "CREATED" && (await subsOf(U.a)) === 0);

const o2 = await startOrder(ca);
res = await browserReturn(payuPost(o2.form!.fields, { status: "failure", unmappedstatus: "userCancelled" }));
const r2 = await orderRow(o2.orderId);
check("signed cancel post: order marked FAILED, attempt recorded", r2.status === "FAILED" && r2.payments.length === 1 && r2.payments[0]!.status === "FAILED");
const raw2 = JSON.stringify(r2.payments[0]!.rawResponse);
check("…stored payload keeps no card number, email or name", !raw2.includes("XXXX") && !raw2.includes("example.test") && !raw2.includes("hash"), raw2.slice(0, 120));
const page2 = await (await fetch(`${BASE}/checkout/${o2.orderId}`, { headers: { cookie: ca } })).text();
check("order page says the payment was not completed, gives the reason and offers Try again", page2.includes("Payment not completed") && page2.includes("Transaction failed at bank end") && page2.includes("Try again"));

// The page streams, so "not found" arrives as Next's 404 boundary rather than an HTTP 404.
const page2other = await (await fetch(`${BASE}/checkout/${o2.orderId}`, { headers: { cookie: cb } })).text();
check(
  "another member gets 'not found' and none of the order's details",
  page2other.includes("NEXT_HTTP_ERROR_FALLBACK;404") && !page2other.includes("Payment not completed") && !page2other.includes("1,815"),
);

res = await fetch(`${BASE}/api/v1/payments/return/payu`, { redirect: "manual" });
check("opening the return URL directly just redirects", res.status === 303);

section("Webhooks (server to server)");
let w = await webhook(payuPost(f1, { status: "success", badHash: true }));
check("webhook with a wrong hash is refused (403)", w.status === 403);
w = await webhook(JSON.stringify({ action: "refund", merchantTxnId: f1.txnid }), "application/json");
check("unsigned JSON (refund/dispute) webhook is refused", w.status === 403);
w = await webhook(payuPost(f1, { status: "success", amount: "1.00" }));
check("signed webhook with the wrong amount: recorded, not activated", w.status === 200 && (await orderRow(o1.orderId)).status === "CREATED" && (await subsOf(U.a)) === 0, w.json.data?.outcome);

const paidId = `${E2E_PREFIX}paid${randomBytes(3).toString("hex")}`;
const paidHook = payuPost(f1, { status: "success", mihpayid: paidId });
w = await webhook(paidHook);
check("signed success webhook activates the membership", w.status === 200 && w.json.data.outcome === "ACTIVATED", JSON.stringify(w.json.data));
check("…order PAID with exactly one subscription", (await orderRow(o1.orderId)).status === "PAID" && (await subsOf(U.a)) === 1);
w = await webhook(paidHook);
check("the same webhook again is ignored as a duplicate", w.status === 200 && w.json.data.duplicate === true);
w = await webhook(payuPost(f1, { status: "success" }));
check("a second success for the same order never activates twice", w.status === 200 && w.json.data.outcome !== "ACTIVATED" && (await subsOf(U.a)) === 1, w.json.data.outcome);
res = await browserReturn(paidHook);
check("the browser return arriving after the webhook changes nothing", res.status === 303 && (await subsOf(U.a)) === 1);
const page1 = await (await fetch(`${BASE}/checkout/${o1.orderId}`, { headers: { cookie: ca } })).text();
check("receipt shows the PayU payment ID that paid, and no GST", page1.includes("Payment successful") && page1.includes(`${paidId} (PayU)`) && !/GST/i.test(page1));

section("Admin");
const admin = await adminSession();
const adminRes = await fetch(`${BASE}/api/v1/admin/payments`, { headers: { cookie: admin } });
const rows = ((await adminRes.json()) as { data: { items: Array<Record<string, unknown>> } }).data.items;
const row1 = rows.find((r) => r.orderId === o1.orderId);
check(
  "payments list shows PayU, the txnid, PayU's payment ID and status",
  row1?.gatewayName === "PayU" && row1.providerOrderId === o1.orderId && row1.paymentId === paidId && row1.paymentStatus === "SUCCESS" && row1.isTest === true,
  JSON.stringify(row1),
);
const row2 = rows.find((r) => r.orderId === o2.orderId);
check("…flags the extra successful payments on that order (wrong amount, second success)", row1?.successfulPayments === 3);
check("…and the cancelled one as FAILED / userCancelled", row2?.orderStatus === "FAILED" && row2.gatewayStatus === "userCancelled");
const memberRes = await fetch(`${BASE}/api/v1/admin/payments`, { headers: { cookie: cb } });
check("members cannot read the admin payments list", memberRes.status === 403, String(memberRes.status));

await cleanup();
await removeTestAdmins();
await db.$disconnect();
console.log(failures ? `\n${failures} check(s) FAILED` : "\nAll PayU checks passed");
process.exit(failures ? 1 : 0);
