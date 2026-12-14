import "server-only";
import { z } from "zod";
import type { CreateOrderInput, CreatedOrder, GatewayReturn, PaymentOutcome, PaymentProvider, PaymentResult, WebhookEvent } from "./types";
import { paiseToPayUAmount, payuAmountToPaise, payuCommandHash, payuRequestHash, payuResponseHash, payuText, sameHash } from "./payu-hash";

/** Endpoints from docs.payu.in (Hosted Checkout `_payment`, Verify Payment API). */
const ENDPOINTS = {
  test: { pay: "https://test.payu.in/_payment", api: "https://test.payu.in/merchant/postservice?form=2" },
  live: { pay: "https://secure.payu.in/_payment", api: "https://info.payu.in/merchant/postservice?form=2" },
} as const;

export interface PayUConfig {
  key: string;
  salt: string;
  mode: "test" | "live";
}

/** Fields worth keeping for audits. Card numbers, names, email and phone are left out on purpose. */
const AUDIT_FIELDS = [
  "mihpayid", "txnid", "status", "unmappedstatus", "mode", "amount", "amt", "net_amount_debit", "additionalCharges",
  "additional_charges", "bank_ref_num", "bankcode", "PG_TYPE", "error", "error_code", "error_Message", "field9", "addedon",
] as const;

function auditCopy(r: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k of AUDIT_FIELDS) {
    const v = r[k];
    if (typeof v === "string" || typeof v === "number") out[k] = String(v).slice(0, 300);
  }
  return out;
}

function outcomeOf(status: string): PaymentOutcome {
  const s = status.trim().toLowerCase();
  if (s === "success") return "SUCCESS";
  if (s === "pending") return "PENDING";
  return "FAILED";
}

const METHODS: Record<string, string> = { CC: "card", DC: "card", CREDITCARD: "card", DEBITCARD: "card", NB: "netbanking", UPI: "upi", CASH: "wallet", WALLET: "wallet", EMI: "emi", BNPL: "paylater" };
const methodOf = (mode: string | undefined): string | null => {
  if (!mode) return null;
  return METHODS[mode.toUpperCase()] ?? mode.toLowerCase().slice(0, 40);
};

const verifyResponseSchema = z.object({
  status: z.union([z.number(), z.string()]),
  transaction_details: z.record(z.string(), z.record(z.string(), z.unknown())).optional(),
});

/**
 * PayU Hosted Checkout. The member's browser POSTs a signed form to PayU; PayU POSTs the result back
 * to our surl/furl (through the browser) and to the webhook (server to server). Both carry PayU's
 * reverse hash, which only PayU and we can compute (it includes the salt). A success is only applied
 * once confirmed with the Verify Payment API or by a hash-checked webhook.
 */
export class PayUPaymentProvider implements PaymentProvider {
  readonly name = "payu" as const;
  readonly testMode: boolean;

  constructor(private readonly cfg: PayUConfig) {
    this.testMode = cfg.mode === "test";
  }

  async createOrder(input: CreateOrderInput): Promise<CreatedOrder> {
    if (input.customer.email.includes("|")) throw new Error("Email cannot be sent to PayU");
    // Our order ID (a 25-character cuid) is PayU's txnid, so support can match the two directly.
    const txnid = input.orderId;
    const fields: Record<string, string> = {
      key: this.cfg.key,
      txnid,
      amount: paiseToPayUAmount(input.amountPaise),
      productinfo: payuText(input.productInfo, 100, "Nammawedding membership"),
      firstname: payuText(input.customer.name.split(" ")[0] ?? "", 60, "Member"),
      email: input.customer.email,
      surl: input.callbackUrl,
      furl: input.callbackUrl,
    };
    const phone = (input.customer.phone ?? "").replace(/\D/g, "").slice(-10);
    if (phone.length === 10) fields.phone = phone;
    fields.hash = payuRequestHash(
      { key: fields.key!, txnid, amount: fields.amount!, productinfo: fields.productinfo!, firstname: fields.firstname!, email: fields.email! },
      this.cfg.salt,
    );
    const action = ENDPOINTS[this.cfg.mode].pay;
    return { providerOrderId: txnid, checkoutUrl: action, form: { action, fields } };
  }

  /** Reads a PayU response (surl/furl post or payment webhook). Null if the hash or merchant key is wrong. */
  private readSigned(r: Record<string, string>): PaymentResult | null {
    if (!r.txnid || !r.status || !r.hash) return null;
    if (r.key !== this.cfg.key) return null;
    if (!sameHash(r.hash, payuResponseHash(r, this.cfg.salt))) return null;
    const amountPaise = payuAmountToPaise(r.amount ?? "");
    if (!Number.isFinite(amountPaise)) return null;
    return {
      providerOrderId: r.txnid,
      providerPaymentId: r.mihpayid || `txn_${r.txnid}`,
      status: outcomeOf(r.status),
      amountPaise,
      method: methodOf(r.mode),
      raw: auditCopy(r),
    };
  }

  handleReturn(rawBody: string): GatewayReturn {
    const r = Object.fromEntries(new URLSearchParams(rawBody));
    return { providerOrderId: r.txnid || null, result: this.readSigned(r) };
  }

  async handleWebhook(rawBody: string, headers: Headers): Promise<WebhookEvent> {
    // Payment (Successful / Failed) webhooks are form-encoded and hashed like surl/furl. Refund and
    // dispute webhooks are JSON without a hash; we do not subscribe to them (see deploy/README.md).
    if ((headers.get("content-type") ?? "").toLowerCase().includes("application/json")) {
      throw new Error("Unsupported PayU webhook type");
    }
    const r = Object.fromEntries(new URLSearchParams(rawBody));
    const result = this.readSigned(r);
    if (!result) throw new Error("Invalid PayU webhook hash");
    const status = (r.status ?? "").toLowerCase();
    return { eventId: `${result.providerPaymentId}:${status}:${(r.unmappedstatus ?? "").toLowerCase()}`, eventType: `payment.${status}`, result };
  }

  /** Verify Payment API: PayU's own record of the transaction, fetched server to server. */
  async verifyPayment(txnid: string): Promise<PaymentResult | null> {
    const command = "verify_payment";
    const res = await fetch(ENDPOINTS[this.cfg.mode].api, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
      body: new URLSearchParams({ key: this.cfg.key, command, var1: txnid, hash: payuCommandHash(this.cfg.key, command, txnid, this.cfg.salt) }),
      signal: AbortSignal.timeout(15_000),
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`PayU verify_payment HTTP ${res.status}`);
    const body = verifyResponseSchema.parse(JSON.parse(await res.text()));
    const d = body.transaction_details?.[txnid];
    const str = (k: string): string => {
      const v = d?.[k];
      return typeof v === "string" || typeof v === "number" ? String(v) : "";
    };
    if (!d || !str("status") || str("status").toLowerCase() === "not found") return null;
    const amountPaise = payuAmountToPaise(str("amt") || str("transaction_amount"));
    if (!Number.isFinite(amountPaise)) throw new Error("PayU verify_payment returned no amount");
    return {
      providerOrderId: txnid,
      providerPaymentId: str("mihpayid") || `txn_${txnid}`,
      status: outcomeOf(str("status")),
      amountPaise,
      method: methodOf(str("mode")),
      raw: auditCopy(d),
    };
  }
}
