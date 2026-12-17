/**
 * A stand-in for Paytm's staging servers, for automated tests only (the app uses it when PAYTM_MODE="test" and
 * PAYTM_TEST_HOST points here, outside production). It behaves like Paytm's documented APIs:
 *
 *   POST /theia/api/v1/initiateTransaction?mid&orderId   checks our signature, returns a txnToken (signed)
 *   POST /theia/api/v1/showPaymentPage?mid&orderId       the hosted payment page: Pay / Fail / Pending / Close
 *   POST /v3/order/status                                 checks our signature, returns its record (signed)
 *
 * After a button press it records the transaction and posts the signed result (CHECKSUMHASH) to the order's
 * callbackUrl through the browser, like Paytm. Every signature uses Paytm's official library, so a request
 * the app signs wrongly is refused here just as Paytm would refuse it.
 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { randomBytes } from "node:crypto";
import { signPaytmBody, signPaytmFields, verifyPaytmResponse } from "../../src/server/providers/payment/paytm-checksum";

export type FakeStatus = "TXN_SUCCESS" | "TXN_FAILURE" | "PENDING";

export interface FakeTxn {
  txnId: string;
  status: FakeStatus;
  /** Rupees as Paytm writes them ("1.00"). */
  amount: string;
  respCode: string;
  respMsg: string;
  mode: string;
}

export interface FakeOrder {
  orderId: string;
  amount: string;
  callbackUrl: string;
  custId: string;
  txnToken: string;
  txn: FakeTxn | null;
}

export interface FakePaytm {
  url: string;
  orders: Map<string, FakeOrder>;
  /** Requests whose signature did not verify (should stay 0). */
  badSignatures: number;
  statusCalls: number;
  /** Makes the status API answer HTTP 503, as if Paytm were down. */
  down: boolean;
  /** Sets Paytm's record of an order's transaction (what the status API will say). */
  setTxn(orderId: string, txn: Partial<FakeTxn> & { status: FakeStatus }): FakeTxn;
  /** The fields Paytm would post to the callback URL / webhook for that transaction, signed. */
  signedPost(orderId: string, over?: Record<string, string>): Promise<Record<string, string>>;
  close(): Promise<void>;
}

const RESP: Record<FakeStatus, [string, string]> = {
  TXN_SUCCESS: ["01", "Txn Success"],
  TXN_FAILURE: ["227", "Your payment has been declined by your bank."],
  PENDING: ["402", "Looks like the payment is not complete. Please wait while we confirm the status with your bank."],
};

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  return Buffer.concat(chunks).toString("utf8");
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

function autoPost(action: string, fields: Record<string, string>): string {
  const inputs = Object.entries(fields)
    .map(([k, v]) => `<input type="hidden" name="${esc(k)}" value="${esc(v)}">`)
    .join("");
  return `<!doctype html><html><body><p>Redirecting to the merchant…</p><form id="f" method="post" action="${esc(action)}">${inputs}</form><script>document.getElementById("f").submit()</script></body></html>`;
}

export async function startFakePaytm(opts: { port: number; mid: string; merchantKey: string }): Promise<FakePaytm> {
  const { mid, merchantKey } = opts;
  const state: FakePaytm = {
    url: `http://127.0.0.1:${opts.port}`,
    orders: new Map(),
    badSignatures: 0,
    statusCalls: 0,
    down: false,
    setTxn(orderId, txn) {
      const o = state.orders.get(orderId);
      if (!o) throw new Error(`fake Paytm: unknown order ${orderId}`);
      const [respCode, respMsg] = RESP[txn.status];
      o.txn = {
        txnId: txn.txnId ?? o.txn?.txnId ?? `2026121711121280011016${randomBytes(5).toString("hex")}`,
        status: txn.status,
        amount: txn.amount ?? o.amount,
        respCode: txn.respCode ?? respCode,
        respMsg: txn.respMsg ?? respMsg,
        mode: txn.mode ?? "UPI",
      };
      return o.txn;
    },
    async signedPost(orderId, over = {}) {
      const o = state.orders.get(orderId);
      if (!o?.txn) throw new Error(`fake Paytm: no transaction on ${orderId}`);
      const f: Record<string, string> = {
        CURRENCY: "INR",
        GATEWAYNAME: o.txn.mode === "PPI" ? "WALLET" : "PPBLC",
        RESPMSG: o.txn.respMsg,
        BANKNAME: o.txn.mode === "PPI" ? "WALLET" : "",
        PAYMENTMODE: o.txn.mode,
        MID: mid,
        RESPCODE: o.txn.respCode,
        TXNID: o.txn.txnId,
        TXNAMOUNT: o.txn.amount,
        ORDERID: orderId,
        STATUS: o.txn.status,
        BANKTXNID: o.txn.status === "TXN_SUCCESS" ? String(Date.now()).slice(-12) : "",
        TXNDATE: "2026-12-17 15:13:02.0",
        ...over,
      };
      delete f.CHECKSUMHASH;
      f.CHECKSUMHASH = await signPaytmFields(f, merchantKey);
      return f;
    },
    close: () => new Promise((r) => server.close(() => r())),
  };

  /** Paytm's JSON envelope: the head signature covers the body text exactly as sent. */
  async function json(res: ServerResponse, body: Record<string, unknown>) {
    const text = JSON.stringify(body);
    const signature = await signPaytmBody(text, merchantKey);
    res.writeHead(200, { "content-type": "application/json" });
    res.end(`{"head":{"responseTimestamp":"${Date.now()}","version":"v1","signature":"${signature}"},"body":${text}}`);
  }

  /** Reads a signed JSON request; null (and counted) when the signature is wrong. */
  function signed(raw: string): Record<string, unknown> | null {
    const parsed = JSON.parse(raw) as { body?: Record<string, unknown>; head?: { signature?: string } };
    if (!parsed.body || !verifyPaytmResponse(raw, parsed.body, parsed.head?.signature, merchantKey)) {
      state.badSignatures++;
      return null;
    }
    return parsed.body;
  }

  async function handle(req: IncomingMessage, res: ServerResponse) {
    const url = new URL(req.url ?? "/", state.url);
    const raw = await readBody(req);

    if (req.method === "POST" && url.pathname === "/theia/api/v1/initiateTransaction") {
      const body = signed(raw);
      if (!body) return json(res, { resultInfo: { resultStatus: "F", resultCode: "2005", resultMsg: "Checksum provided is invalid" } });
      const amount = (body.txnAmount as { value?: string; currency?: string } | undefined) ?? {};
      const userInfo = (body.userInfo as { custId?: string } | undefined) ?? {};
      const ok =
        body.requestType === "Payment" &&
        body.mid === mid &&
        url.searchParams.get("mid") === mid &&
        body.orderId === url.searchParams.get("orderId") &&
        typeof body.websiteName === "string" &&
        typeof body.callbackUrl === "string" &&
        amount.currency === "INR" &&
        /^\d+\.\d{2}$/.test(amount.value ?? "") &&
        !!userInfo.custId;
      if (!ok) return json(res, { resultInfo: { resultStatus: "F", resultCode: "1001", resultMsg: "Request parameters are not valid" } });
      const orderId = body.orderId as string;
      const txnToken = randomBytes(16).toString("hex");
      state.orders.set(orderId, { orderId, amount: amount.value!, callbackUrl: body.callbackUrl as string, custId: userInfo.custId!, txnToken, txn: null });
      return json(res, { resultInfo: { resultStatus: "S", resultCode: "0000", resultMsg: "Success" }, txnToken, isPromoCodeValid: false, authenticated: false });
    }

    if (req.method === "POST" && url.pathname === "/theia/api/v1/showPaymentPage") {
      const f = Object.fromEntries(new URLSearchParams(raw));
      const o = state.orders.get(f.orderId ?? "");
      if (!o || f.mid !== mid || f.txnToken !== o.txnToken || url.searchParams.get("orderId") !== o.orderId) {
        res.writeHead(400, { "content-type": "text/plain" });
        return res.end("Invalid txnToken");
      }
      const button = (outcome: string, label: string) =>
        `<form method="post" action="/__pay"><input type="hidden" name="orderId" value="${esc(o.orderId)}"><input type="hidden" name="outcome" value="${outcome}"><button type="submit">${label}</button></form>`;
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      return res.end(
        `<!doctype html><html><body><h1>Fake Paytm (test)</h1><p id="amount">₹${esc(o.amount)}</p>${button("TXN_SUCCESS", "Pay")}${button("TXN_FAILURE", "Fail")}${button("PENDING", "Leave pending")}${button("CLOSE", "Close")}</body></html>`,
      );
    }

    if (req.method === "POST" && url.pathname === "/__pay") {
      const f = Object.fromEntries(new URLSearchParams(raw));
      const o = state.orders.get(f.orderId ?? "");
      if (!o) {
        res.writeHead(404);
        return res.end();
      }
      if (f.outcome === "CLOSE") {
        // The member left the page: Paytm reports 141 and no transaction is kept on record.
        state.setTxn(o.orderId, { status: "TXN_FAILURE", respCode: "141", respMsg: "User has not completed transaction." });
        const post = await state.signedPost(o.orderId, { TXNID: "", BANKTXNID: "" });
        o.txn = null;
        res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
        return res.end(autoPost(o.callbackUrl, post));
      }
      state.setTxn(o.orderId, { status: f.outcome as FakeStatus });
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      return res.end(autoPost(o.callbackUrl, await state.signedPost(o.orderId)));
    }

    if (req.method === "POST" && url.pathname === "/v3/order/status") {
      state.statusCalls++;
      if (state.down) {
        res.writeHead(503, { "content-type": "text/plain" });
        return res.end("Service Unavailable");
      }
      const body = signed(raw);
      if (!body) return json(res, { resultInfo: { resultStatus: "TXN_FAILURE", resultCode: "2005", resultMsg: "Checksum provided is invalid" } });
      const o = state.orders.get(String(body.orderId));
      if (body.mid !== mid || !o) return json(res, { resultInfo: { resultStatus: "TXN_FAILURE", resultCode: "334", resultMsg: "Invalid Order Id." } });
      if (!o.txn) {
        // Opened but never paid.
        return json(res, { resultInfo: { resultStatus: "PENDING", resultCode: "402", resultMsg: "Looks like the payment is not complete." }, orderId: o.orderId, mid, txnAmount: o.amount });
      }
      const t = o.txn;
      return json(res, {
        resultInfo: { resultStatus: t.status, resultCode: t.respCode, resultMsg: t.respMsg },
        txnId: t.txnId,
        bankTxnId: t.status === "TXN_SUCCESS" ? "634912345678" : "",
        orderId: o.orderId,
        txnAmount: t.amount,
        txnType: "SALE",
        gatewayName: "PPBLC",
        bankName: "",
        mid,
        paymentMode: t.mode,
        refundAmt: "0.00",
        txnDate: "2026-12-17 15:13:02.0",
      });
    }

    res.writeHead(404);
    res.end();
  }

  const server: Server = createServer((req, res) => {
    handle(req, res).catch((err: unknown) => {
      console.error("fake Paytm error:", err);
      if (!res.headersSent) res.writeHead(500);
      res.end();
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(opts.port, "127.0.0.1", () => resolve());
  });
  return state;
}
