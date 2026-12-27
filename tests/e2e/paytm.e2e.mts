/**
 * End-to-end Paytm checks against a running app in Paytm TEST mode, with a stand-in Paytm gateway
 * (tests/e2e/fake-paytm.mts) in place of Paytm's staging servers. Local only: it creates throwaway members.
 *
 *   .env: PAYTM_MID / PAYTM_MERCHANT_KEY / PAYTM_WEBSITE (staging keys); TEST_PRICE_RUPEES="1" optional
 *   export PAYMENT_PROVIDER=paytm PAYTM_MODE=test PAYTM_TEST_HOST=http://127.0.0.1:4790 APP_URL=http://localhost:3100
 *   SMTP_HOST= npx next dev -p 3100 > e2e-server.log 2>&1
 *   BASE_URL=http://localhost:3100 EMAIL_LOG_FILE=e2e-server.log npm run test:e2e:paytm
 *
 * The stand-in checks every signature the app makes with Paytm's official library and signs everything it
 * sends back, so this proves: the app signs Initiate Transaction and Transaction Status correctly; a browser
 * callback or webhook only counts with a valid CHECKSUMHASH, and a success only activates once the Transaction
 * Status API agrees; wrong amounts are refused; one order never activates twice; the failed / cancelled /
 * pending pages work; and receipt, email and admin list show Paytm's transaction ID. A real browser then pays
 * through the stand-in's payment page (Chrome via playwright-core; skipped with SKIP_BROWSER=1).
 * Paying on Paytm's real staging page is a manual step: see TESTING.md.
 */
import { chromium } from "playwright-core";
import { BASE, call, check, db, finish, adminSession, fresh, makeMember, removeMembers, section, session, emailsTo, settle } from "./helpers.mjs";
import { startFakePaytm } from "./fake-paytm.mjs";

const HOST = process.env.PAYTM_TEST_HOST ?? "";
const MID = process.env.PAYTM_MID ?? "";
const KEY = process.env.PAYTM_MERCHANT_KEY ?? "";
// The app's APP_URL must be BASE_URL (Paytm posts the result back to APP_URL/api/v1/payments/return/paytm).
const APP_URL = process.env.APP_URL ?? "http://localhost:3000";
if (new URL(APP_URL).origin !== new URL(BASE).origin) {
  console.error(`Start the app and this test with APP_URL=${BASE} (it is ${APP_URL}).`);
  process.exit(1);
}
if (process.env.PAYMENT_PROVIDER !== "paytm" || process.env.PAYTM_MODE !== "test" || !HOST || !MID || !KEY) {
  console.error("Run with PAYMENT_PROVIDER=paytm PAYTM_MODE=test PAYTM_TEST_HOST=http://127.0.0.1:4790 (the app too), and Paytm staging keys in .env.");
  process.exit(1);
}

const fake = await startFakePaytm({ port: Number(new URL(HOST).port), mid: MID, merchantKey: KEY });
const started = new Date();
const A = await makeMember("paytm-a", "FEMALE");
const B = await makeMember("paytm-b", "MALE");
const C = await makeMember("paytm-c", "FEMALE");
const members = [A, B, C];

interface Started {
  orderId: string;
  checkoutUrl: string;
  form: { action: string; fields: Record<string, string> } | null;
}
async function startOrder(cookie: string, planCode = "GOLD"): Promise<Started> {
  const r = await call<Started>(cookie, "POST", "/orders", { planCode });
  if (!r.json.success) throw new Error(`Could not start an order (${r.status} ${r.text.slice(0, 200)})`);
  if (r.text.includes(KEY)) throw new Error("The merchant key was sent to the browser!");
  return r.json.data;
}
async function callback(fields: Record<string, string>) {
  return fetch(`${BASE}/api/v1/payments/return/paytm`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", origin: HOST },
    body: new URLSearchParams(fields).toString(),
    redirect: "manual",
  });
}
async function webhook(body: string, type = "application/x-www-form-urlencoded") {
  const res = await fetch(`${BASE}/api/v1/payments/webhook/paytm`, { method: "POST", headers: { "content-type": type }, body });
  const text = await res.text();
  let json: { success: boolean; data: { duplicate: boolean; outcome?: string } } | null = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* not JSON */
  }
  return { status: res.status, json };
}
const form = (f: Record<string, string>) => new URLSearchParams(f).toString();
const orderRow = (id: string) =>
  db.order.findUniqueOrThrow({
    where: { id },
    select: { status: true, isTest: true, amountPaise: true, provider: true, providerOrderId: true, planSnapshot: true, payments: true, subscription: true },
  });
const subsOf = (userId: string) => db.subscription.count({ where: { userId } });
const page = async (cookie: string, orderId: string) => (await fetch(`${BASE}/checkout/${orderId}`, { headers: { cookie } })).text();
const rupees = (paise: number) => `${Math.floor(paise / 100)}.${String(paise % 100).padStart(2, "0")}`;

try {
  const ca = await session(A.email);
  const cb = await session(B.email);

  section("Creating an order (Initiate Transaction)");
  const o1 = await startOrder(ca);
  const r1 = await orderRow(o1.orderId);
  const f1 = o1.form?.fields ?? {};
  const testPrice = process.env.TEST_PRICE_RUPEES ? Number(process.env.TEST_PRICE_RUPEES) * 100 : null;
  check(
    "the browser gets a form for Paytm's payment page (showPaymentPage)",
    o1.form?.action === `${HOST}/theia/api/v1/showPaymentPage?mid=${encodeURIComponent(MID)}&orderId=${o1.orderId}`,
    o1.form?.action,
  );
  check("…with only mid, orderId and txnToken", Object.keys(f1).sort().join(",") === "mid,orderId,txnToken" && f1.orderId === o1.orderId && f1.mid === MID);
  check("Paytm accepted the app's signature (official checksum library)", fake.orders.has(o1.orderId) && fake.badSignatures === 0);
  const fo1 = fake.orders.get(o1.orderId);
  check("callback URL is our return route", fo1?.callbackUrl === `${APP_URL}/api/v1/payments/return/paytm`, fo1?.callbackUrl);
  check("amount sent to Paytm is exactly the order amount", fo1?.amount === rupees(r1.amountPaise), `${fo1?.amount} vs ${r1.amountPaise}`);
  if (testPrice) check(`TEST_PRICE_RUPEES: the order charges ₹${testPrice / 100}, not the plan price`, r1.amountPaise === testPrice);
  check("order is stored as a Paytm test order, our ID = Paytm orderId", r1.provider === "paytm" && r1.isTest && r1.providerOrderId === o1.orderId);
  // React separates text and values with <!-- --> markers.
  const checkoutHtml = (await (await fetch(`${BASE}/checkout?plan=GOLD`, { headers: { cookie: ca } })).text()).replaceAll("<!-- -->", "");
  check("checkout page names Paytm and shows test mode", checkoutHtml.includes("You will pay securely on Paytm") && checkoutHtml.includes("Test mode"));
  if (testPrice) check("…and the test price", checkoutHtml.includes("Test price"));
  check("the merchant key is not in the checkout page", !checkoutHtml.includes(KEY));

  section("Browser callback is never trusted on its own");
  fake.setTxn(o1.orderId, { status: "TXN_SUCCESS" });
  const good1 = await fake.signedPost(o1.orderId);
  fake.orders.get(o1.orderId)!.txn = null; // Paytm has no such payment on record
  let res = await callback({ ...good1, CHECKSUMHASH: good1.CHECKSUMHASH!.slice(0, -6) + "AAAAA=" });
  check("tampered checksum: redirected to the order page", res.status === 303 && res.headers.get("location") === `${APP_URL}/checkout/${o1.orderId}`, `${res.status} ${res.headers.get("location")}`);
  check("…nothing activated", (await orderRow(o1.orderId)).status === "CREATED" && (await subsOf(A.userId)) === 0);
  const statusBefore = fake.statusCalls;
  res = await callback(good1);
  check("valid checksum, but the Transaction Status API has no payment: not activated", res.status === 303 && (await orderRow(o1.orderId)).status === "CREATED" && (await subsOf(A.userId)) === 0);
  check("…the app did ask the Transaction Status API", fake.statusCalls > statusBefore);
  res = await callback({ ...good1, TXNAMOUNT: "0.01" });
  check("changed amount breaks the checksum: not activated", (await subsOf(A.userId)) === 0);

  const wrongAmt = await startOrder(ca);
  const amt = (await orderRow(wrongAmt.orderId)).amountPaise;
  fake.setTxn(wrongAmt.orderId, { status: "TXN_SUCCESS", amount: rupees(amt - 1) });
  res = await callback(await fake.signedPost(wrongAmt.orderId));
  const rw = await orderRow(wrongAmt.orderId);
  check("Paytm confirms a success for 1 paisa less: recorded, never activated", rw.status === "CREATED" && rw.payments.some((p) => p.status === "SUCCESS") && (await subsOf(A.userId)) === 0);

  section("Failed, cancelled and pending");
  const o2 = await startOrder(ca);
  fake.setTxn(o2.orderId, { status: "TXN_FAILURE", respCode: "141", respMsg: "User has not completed transaction." });
  const closed = await fake.signedPost(o2.orderId, { TXNID: "", BANKTXNID: "" });
  fake.orders.get(o2.orderId)!.txn = null;
  res = await callback(closed);
  const r2 = await orderRow(o2.orderId);
  check("member closed Paytm's page (141): order FAILED, attempt recorded", r2.status === "FAILED" && r2.payments.length === 1 && r2.payments[0]!.status === "FAILED");
  const raw2 = JSON.stringify(r2.payments[0]!.rawResponse);
  check("…stored payload keeps no checksum, MID or email", !raw2.includes("CHECKSUMHASH") && !raw2.includes(MID) && !raw2.includes("example.test"), raw2.slice(0, 160));
  let html = await page(ca, o2.orderId);
  check("order page: 'Payment not completed' with Try again", html.includes("Payment not completed") && html.includes("Try again"));

  const o3 = await startOrder(ca);
  fake.setTxn(o3.orderId, { status: "TXN_FAILURE" });
  await callback(await fake.signedPost(o3.orderId));
  html = await page(ca, o3.orderId);
  check(
    "bank declined (227): 'Payment did not go through', the bank's reason and Try again",
    (await orderRow(o3.orderId)).status === "FAILED" && html.includes("Payment did not go through") && html.includes("declined by your bank") && html.includes("Try again"),
  );

  const o4 = await startOrder(ca);
  const t4 = fake.setTxn(o4.orderId, { status: "PENDING" });
  await callback(await fake.signedPost(o4.orderId));
  html = await page(ca, o4.orderId);
  check("pending: 'Your bank is still confirming' with Check again, not activated", html.includes("Your bank is still confirming") && html.includes("Check again") && (await subsOf(A.userId)) === 0);
  fake.setTxn(o4.orderId, { status: "TXN_SUCCESS" });
  html = await page(ca, o4.orderId);
  check("Check again after Paytm confirms: membership activated", html.includes("Payment successful") && (await orderRow(o4.orderId)).status === "PAID" && (await subsOf(A.userId)) === 1);
  check("receipt shows the Paytm transaction ID, and no GST", html.includes("Paytm transaction ID") && html.includes(`${t4.txnId} (Paytm)`) && !/GST/i.test(html));
  if (testPrice) check("…and marks the test price", html.includes("Test price"));
  res = await callback(await fake.signedPost(o4.orderId));
  check("the success callback arriving afterwards changes nothing", res.status === 303 && (await subsOf(A.userId)) === 1);
  await settle(800);
  if (process.env.EMAIL_LOG_FILE) {
    const mail = emailsTo(A.email, /membership is active/).at(-1);
    check("activation email shows the Paytm transaction ID", !!mail && mail.text.includes(`Paytm transaction ID ${t4.txnId}`), mail?.text.slice(0, 300));
  }
  const other = await page(cb, o4.orderId);
  check("another member gets 'not found' for this order", other.includes("NEXT_HTTP_ERROR_FALLBACK;404") && !other.includes(t4.txnId));

  section("Webhooks (server to server)");
  const o5 = await startOrder(cb);
  fake.setTxn(o5.orderId, { status: "TXN_SUCCESS" });
  const hook5 = await fake.signedPost(o5.orderId);
  let w = await webhook(form({ ...hook5, CHECKSUMHASH: "bm90IGEgcmVhbCBjaGVja3N1bQ==" }));
  check("webhook with a wrong checksum is refused (403)", w.status === 403);
  const otherMid = { ...hook5, MID: "OTHERM00000000000000" };
  delete (otherMid as Record<string, string>).CHECKSUMHASH;
  w = await webhook(form(otherMid));
  check("webhook without a checksum is refused (403)", w.status === 403);

  fake.setTxn(o5.orderId, { status: "PENDING" });
  w = await webhook(form(hook5));
  check("signed 'success' webhook while Paytm's status API says PENDING: not activated", w.status === 200 && w.json?.data.outcome !== "ACTIVATED" && (await subsOf(B.userId)) === 0, JSON.stringify(w.json));

  fake.setTxn(o5.orderId, { status: "TXN_SUCCESS" });
  const hook5b = await fake.signedPost(o5.orderId, { RESPMSG: "Txn Success." });
  fake.down = true;
  w = await webhook(form(hook5b));
  check("status API unreachable: webhook answers 503 so Paytm retries, nothing activated", w.status === 503 && (await subsOf(B.userId)) === 0, String(w.status));
  fake.down = false;
  w = await webhook(form(hook5b));
  check("the retried webhook activates once Paytm confirms", w.status === 200 && w.json?.data.outcome === "ACTIVATED", JSON.stringify(w.json));
  check("…order PAID with exactly one subscription", (await orderRow(o5.orderId)).status === "PAID" && (await subsOf(B.userId)) === 1);
  w = await webhook(form(hook5b));
  check("the same webhook again is ignored as a duplicate", w.status === 200 && w.json?.data.duplicate === true);
  w = await webhook(form(await fake.signedPost(o5.orderId, { RESPCODE: "01", RESPMSG: "Txn Success" })));
  check("another success notice for the same order never activates twice", w.status === 200 && w.json?.data.outcome !== "ACTIVATED" && (await subsOf(B.userId)) === 1);
  res = await callback(hook5b);
  check("the browser callback after the webhook changes nothing", res.status === 303 && (await subsOf(B.userId)) === 1);
  w = await webhook(JSON.stringify(await fake.signedPost(o3.orderId)), "application/json");
  check("a signed JSON webhook is accepted too", w.status === 200, String(w.status));

  section("Admin");
  const admin = await adminSession();
  const list = await call<{ items: Array<Record<string, unknown>> }>(admin, "GET", "/admin/payments");
  const rows = list.json.data.items;
  const row4 = rows.find((r) => r.orderId === o4.orderId);
  check(
    "payments list: Paytm, orderId, Paytm txn ID, SUCCESS, test, Paytm's status",
    row4?.gatewayName === "Paytm" && row4.provider === "paytm" && row4.providerOrderId === o4.orderId && row4.paymentId === t4.txnId && row4.paymentStatus === "SUCCESS" && row4.isTest === true && row4.gatewayStatus === "01 Txn Success",
    JSON.stringify(row4),
  );
  if (testPrice) check("…marked as a test price", row4?.testPrice === true);
  const row2 = rows.find((r) => r.orderId === o2.orderId);
  check("…the closed one as FAILED with Paytm's code 141", row2?.orderStatus === "FAILED" && String(row2.gatewayStatus).startsWith("141"), JSON.stringify(row2));
  const filtered = await call<{ items: Array<{ provider: string }> }>(admin, "GET", "/admin/payments?provider=paytm");
  check("filtering by gateway = Paytm works", filtered.status === 200 && filtered.json.data.items.length >= 4 && filtered.json.data.items.every((r) => r.provider === "paytm"));
  const csv = await (await fetch(`${BASE}/api/v1/admin/payments/export?provider=paytm`, { headers: { cookie: admin, ...(await fresh(admin)) } })).text();
  check("CSV export has the Paytm txn ID and status", csv.includes(t4.txnId) && csv.includes("01 Txn Success"));
  const bell = await db.notification.findMany({ where: { createdAt: { gte: started }, type: { in: ["ADMIN_PAYMENT", "ADMIN_PAYMENT_FAILED"] }, link: { startsWith: `/admin/users/${B.userId}` } }, select: { userId: true, type: true, title: true } });
  const anAdmin = bell[0]?.userId;
  const paidOrders = await db.order.count({ where: { userId: B.userId, status: "PAID" } });
  check("the admins' bell: one entry per paid order, although notices came twice", bell.filter((n) => n.userId === anAdmin && n.type === "ADMIN_PAYMENT").length === paidOrders && paidOrders > 0, JSON.stringify(bell));
  const failedBell = await db.notification.count({ where: { createdAt: { gte: started }, type: "ADMIN_PAYMENT_FAILED", link: { contains: "#payments" } } });
  check("…and failed payments", failedBell > 0);
  const denied = await call(cb, "GET", "/admin/payments");
  check("members cannot read the admin payments list", denied.status === 403, String(denied.status));
  check("no request from the app had a bad signature", fake.badSignatures === 0, String(fake.badSignatures));

  if (process.env.SKIP_BROWSER !== "1") {
    section("Real browser: checkout → Paytm page → back to the receipt");
    const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH, headless: true } : { channel: "chrome", headless: true });
    try {
      const cc = await session(C.email);
      const [name, ...rest] = cc.split("=");
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
      await ctx.addCookies([{ name: name!, value: rest.join("="), url: BASE, httpOnly: true, sameSite: "Lax" }]);
      const p = await ctx.newPage();
      const cspErrors: string[] = [];
      p.on("console", (m) => {
        if (/Content Security Policy/i.test(m.text())) cspErrors.push(m.text());
      });

      await p.goto(`${BASE}/checkout?plan=GOLD`);
      await p.getByRole("button", { name: /^Pay ₹/ }).click();
      await p.waitForURL((u) => u.origin === new URL(HOST).origin, { timeout: 20_000 });
      check("Pay opens Paytm's payment page (form post allowed by CSP)", (await p.locator("h1").textContent()) === "Fake Paytm (test)" && cspErrors.length === 0, cspErrors.join(" | "));
      await p.getByRole("button", { name: "Fail" }).click();
      await p.waitForURL((u) => u.pathname.startsWith("/checkout/c"), { timeout: 20_000 });
      await p.getByRole("heading", { level: 1 }).waitFor();
      check("a failed payment lands on 'Payment did not go through' with Try again", (await p.content()).includes("Payment did not go through") && (await p.getByRole("link", { name: "Try again" }).count()) === 1);

      await p.getByRole("link", { name: "Try again" }).click();
      await p.waitForURL((u) => u.pathname === "/checkout");
      await p.getByRole("button", { name: /^Pay ₹/ }).click();
      await p.waitForURL((u) => u.origin === new URL(HOST).origin, { timeout: 20_000 });
      await p.getByRole("button", { name: "Pay", exact: true }).click();
      await p.waitForURL((u) => u.pathname.startsWith("/checkout/c"), { timeout: 20_000 });
      await p.getByRole("heading", { level: 1 }).waitFor();
      const body = await p.content();
      check("paying lands on 'Payment successful' with the Paytm transaction ID", body.includes("Payment successful") && body.includes("Paytm transaction ID"));
      check("…and exactly one membership", (await subsOf(C.userId)) === 1);
      await p.reload();
      check("reloading the receipt changes nothing", (await subsOf(C.userId)) === 1 && (await p.content()).includes("Payment successful"));
      await ctx.close();
    } finally {
      await browser.close();
    }
  }
} finally {
  await removeMembers(members.map((m) => m.userId));
  await db.webhookEvent.deleteMany({ where: { provider: "paytm", createdAt: { gte: started } } });
  await fake.close();
}
await finish("Paytm");
