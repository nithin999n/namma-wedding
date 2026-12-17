import "server-only";
import { z } from "zod";
import type { CreateOrderInput, CreatedOrder, GatewayReturn, PaymentOutcome, PaymentProvider, PaymentResult, WebhookEvent } from "./types";
import { paiseToPaytmAmount, paytmAmountToPaise, verifyPaytmFields, verifyPaytmResponse } from "./paytm-checksum";
import { describePaytmResponse, PAYTM_REQUEST_HEADERS, paytmSignedRequest, resolvePaytmHost } from "./paytm-api";

export interface PaytmConfig {
  mid: string;
  merchantKey: string;
  /** WEBSTAGING (staging) or DEFAULT (live), as shown in the Paytm dashboard. */
  website: string;
  mode: "test" | "live";
  /** PAYTM_HOST: another Paytm host than the default for the mode (checked by resolvePaytmHost). */
  host?: string;
  /** Tests only (test mode, outside production): a stand-in gateway's base URL. */
  testHost?: string;
}

/** Fields worth keeping for audits, from callbacks, webhooks and the status API (normalised to the callback names). */
const AUDIT_FIELDS = ["ORDERID", "TXNID", "BANKTXNID", "STATUS", "RESPCODE", "RESPMSG", "PAYMENTMODE", "GATEWAYNAME", "BANKNAME", "TXNAMOUNT", "CURRENCY", "TXNDATE", "SOURCE"] as const;

function auditCopy(r: Record<string, string | undefined>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k of AUDIT_FIELDS) {
    const v = r[k];
    if (v) out[k] = v.slice(0, 300);
  }
  return out;
}

/** TXN_SUCCESS / TXN_FAILURE / PENDING (callback STATUS and status API resultStatus). */
function outcomeOf(status: string): PaymentOutcome {
  const s = status.trim().toUpperCase();
  if (s === "TXN_SUCCESS") return "SUCCESS";
  if (s === "PENDING") return "PENDING";
  return "FAILED";
}

const METHODS: Record<string, string> = { CC: "card", DC: "card", NB: "netbanking", UPI: "upi", PPI: "wallet", PAYTMCC: "paylater", EMI: "emi" };
const methodOf = (mode: string | undefined): string | null => {
  if (!mode) return null;
  return METHODS[mode.toUpperCase()] ?? mode.toLowerCase().slice(0, 40);
};

const resultInfo = z.object({ resultStatus: z.string(), resultCode: z.string().optional(), resultMsg: z.string().optional() }).loose();

const initiateResponse = z.object({
  head: z.object({ signature: z.string().optional() }).loose().optional(),
  body: z.object({ resultInfo, txnToken: z.string().optional() }).loose(),
});

const str = z.union([z.string(), z.number()]).transform(String).optional();
const statusResponse = z.object({
  head: z.object({ signature: z.string().optional() }).loose().optional(),
  body: z
    .object({
      resultInfo,
      txnId: str,
      bankTxnId: str,
      orderId: str,
      txnAmount: str,
      paymentMode: str,
      gatewayName: str,
      bankName: str,
      mid: str,
      txnDate: str,
    })
    .loose(),
});

/** Form fields of a callback / webhook post, as strings (JSON webhooks are flattened the same way). */
function fieldsOf(rawBody: string, contentType: string): Record<string, string> {
  if (contentType.toLowerCase().includes("application/json")) {
    const parsed: unknown = JSON.parse(rawBody);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Unexpected Paytm webhook body");
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") out[k] = String(v);
      else if (v === null) out[k] = "";
      else throw new Error("Nested Paytm webhook fields are not supported");
    }
    return out;
  }
  return Object.fromEntries(new URLSearchParams(rawBody));
}

/**
 * Paytm Payment Gateway: Initiate Transaction (server) → Paytm's hosted payment page (the member's
 * browser POSTs mid/orderId/txnToken to showPaymentPage) → Paytm POSTs the result to our callback URL
 * through the browser, and to the payment-status webhook. Both carry CHECKSUMHASH, which only Paytm and
 * we can make (it needs the merchant key). A success is only applied once Paytm's Transaction Status API
 * confirms it server to server: for callbacks and for webhooks (confirmWebhookSuccess).
 */
export class PaytmPaymentProvider implements PaymentProvider {
  readonly name = "paytm" as const;
  readonly testMode: boolean;
  readonly confirmWebhookSuccess = true;
  private readonly host: string;

  constructor(private readonly cfg: PaytmConfig) {
    // AES-128 needs a 16-byte key; say so plainly instead of failing inside the crypto library.
    if (Buffer.byteLength(cfg.merchantKey, "utf8") !== 16) throw new Error("PAYTM_MERCHANT_KEY must be the 16-character merchant key from the Paytm dashboard.");
    this.testMode = cfg.mode === "test";
    this.host = cfg.mode === "test" && cfg.testHost ? cfg.testHost.replace(/\/+$/, "") : resolvePaytmHost(cfg.mode, cfg.host);
  }

  private async post(
    path: string,
    body: Record<string, unknown>,
    query?: { mid: string; orderId: string },
  ): Promise<{ text: string; json: unknown; describe: () => string }> {
    const req = await paytmSignedRequest(this.host, path, body, this.cfg.merchantKey, query);
    const res = await fetch(req.url, {
      method: "POST",
      headers: PAYTM_REQUEST_HEADERS,
      body: req.payload,
      signal: AbortSignal.timeout(15_000),
      cache: "no-store",
    });
    const text = await res.text();
    const describe = () => `${this.host}${path} → ${describePaytmResponse(res, text, this.cfg.mid, this.cfg.merchantKey)}`;
    if (!res.ok) throw new Error(`Paytm ${path} failed: ${describe()}`);
    try {
      return { text, json: JSON.parse(text), describe };
    } catch {
      throw new Error(`Paytm ${path} did not answer JSON: ${describe()}`);
    }
  }

  /** Warns (never logs the key or signature) when a response's signature does not check out; TLS to Paytm's host still vouches for it. */
  private checkResponseSignature(what: string, text: string, body: unknown, signature: string | undefined): void {
    if (signature && !verifyPaytmResponse(text, body, signature, this.cfg.merchantKey)) {
      console.warn(`[payments] paytm ${what} response signature did not verify`);
    }
  }

  async createOrder(input: CreateOrderInput): Promise<CreatedOrder> {
    // Our order ID (a 25-character cuid, letters and digits) is Paytm's orderId, so support can match the two directly.
    const orderId = input.orderId;
    if (!/^[A-Za-z0-9_@.-]{1,50}$/.test(orderId)) throw new Error("Order ID cannot be sent to Paytm");
    const phone = (input.customer.phone ?? "").replace(/\D/g, "").slice(-10);
    const body = {
      requestType: "Payment",
      mid: this.cfg.mid,
      websiteName: this.cfg.website,
      orderId,
      callbackUrl: input.callbackUrl,
      txnAmount: { value: paiseToPaytmAmount(input.amountPaise), currency: "INR" },
      userInfo: { custId: input.customer.id, email: input.customer.email, ...(phone.length === 10 ? { mobile: phone } : {}) },
    };
    const query = { mid: this.cfg.mid, orderId };
    const { text, json, describe } = await this.post("/theia/api/v1/initiateTransaction", body, query);
    const r = initiateResponse.parse(json);
    const info = r.body.resultInfo;
    if (info.resultStatus !== "S" || !r.body.txnToken) {
      // The whole answer (no secrets: MID masked, no key, no signatures), ready to send to Paytm support with the order ID.
      throw new Error(`Paytm initiateTransaction refused ${info.resultCode ?? "?"} ${(info.resultMsg ?? "").slice(0, 120)} for orderId ${orderId} at ${new Date().toISOString()}: ${describe()}`);
    }
    this.checkResponseSignature("initiateTransaction", text, r.body, r.head?.signature);
    const action = `${this.host}/theia/api/v1/showPaymentPage?mid=${encodeURIComponent(this.cfg.mid)}&orderId=${encodeURIComponent(orderId)}`;
    return { providerOrderId: orderId, checkoutUrl: action, form: { action, fields: { mid: this.cfg.mid, orderId, txnToken: r.body.txnToken } } };
  }

  /** Reads a callback / webhook post. Null if CHECKSUMHASH, the MID, the currency or the amount is wrong. */
  private readSigned(f: Record<string, string>): PaymentResult | null {
    if (!f.ORDERID || !f.STATUS || !f.CHECKSUMHASH) return null;
    if (f.MID !== this.cfg.mid) return null;
    if (!verifyPaytmFields(f, this.cfg.merchantKey)) return null;
    if (f.CURRENCY && f.CURRENCY !== "INR") return null;
    const amountPaise = paytmAmountToPaise(f.TXNAMOUNT ?? "");
    if (!Number.isFinite(amountPaise)) return null;
    return {
      providerOrderId: f.ORDERID,
      // A failure before Paytm assigns a transaction (e.g. the member closed the page) has no TXNID.
      providerPaymentId: f.TXNID || `order_${f.ORDERID}`,
      status: outcomeOf(f.STATUS),
      amountPaise,
      method: methodOf(f.PAYMENTMODE),
      raw: auditCopy({ ...f, SOURCE: "callback" }),
    };
  }

  handleReturn(rawBody: string): GatewayReturn {
    const f = Object.fromEntries(new URLSearchParams(rawBody));
    return { providerOrderId: f.ORDERID || null, result: this.readSigned(f) };
  }

  async handleWebhook(rawBody: string, headers: Headers): Promise<WebhookEvent> {
    const f = fieldsOf(rawBody, headers.get("content-type") ?? "");
    const result = this.readSigned(f);
    if (!result) throw new Error("Invalid Paytm webhook checksum");
    (result.raw as Record<string, string>).SOURCE = "webhook";
    const status = (f.STATUS ?? "").toUpperCase();
    return { eventId: `${result.providerPaymentId}:${status}:${f.RESPCODE ?? ""}`.slice(0, 190), eventType: `payment.${status.toLowerCase()}`, result };
  }

  /** Transaction Status API (v3): Paytm's own record of the order, fetched server to server. */
  async verifyPayment(orderId: string): Promise<PaymentResult | null> {
    const { text, json, describe } = await this.post("/v3/order/status", { mid: this.cfg.mid, orderId });
    const r = statusResponse.parse(json);
    const b = r.body;
    const st = b.resultInfo.resultStatus.toUpperCase();
    // No transaction yet (member has not paid / never opened the page), or Paytm does not know the order.
    if (b.resultInfo.resultCode === "501" && !b.txnId) throw new Error(`Paytm status API: system error for orderId ${orderId}: ${describe()}`);
    if (st === "NO_RECORD_FOUND" || b.resultInfo.resultCode === "331" || b.resultInfo.resultCode === "334") return null;
    // Without a Paytm transaction ID nothing was attempted yet (an opened but unpaid order can read PENDING).
    if (!b.txnId) {
      if (st === "TXN_SUCCESS") throw new Error("Paytm status API reported success without a transaction ID");
      return null;
    }
    if (b.orderId && b.orderId !== orderId) throw new Error("Paytm status API answered for another order");
    if (b.mid && b.mid !== this.cfg.mid) throw new Error("Paytm status API answered for another merchant");
    this.checkResponseSignature("order status", text, b, r.head?.signature);
    const amountPaise = paytmAmountToPaise(b.txnAmount ?? "");
    if (!Number.isFinite(amountPaise)) throw new Error("Paytm status API returned no amount");
    return {
      providerOrderId: orderId,
      providerPaymentId: b.txnId || `order_${orderId}`,
      status: outcomeOf(st),
      amountPaise,
      method: methodOf(b.paymentMode),
      raw: auditCopy({
        ORDERID: orderId,
        TXNID: b.txnId,
        BANKTXNID: b.bankTxnId,
        STATUS: st,
        RESPCODE: b.resultInfo.resultCode,
        RESPMSG: b.resultInfo.resultMsg,
        PAYMENTMODE: b.paymentMode,
        GATEWAYNAME: b.gatewayName,
        BANKNAME: b.bankName,
        TXNAMOUNT: b.txnAmount,
        TXNDATE: b.txnDate,
        SOURCE: "status-api",
      }),
    };
  }
}
