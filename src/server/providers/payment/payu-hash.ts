/**
 * PayU Hosted Checkout hashing, per docs.payu.in "Generate Hash for PayU Hosted Checkout" and the
 * Verify Payment API reference. Pure functions (no env, no I/O) so they can be unit-tested.
 * SHA-512 over the pipe-joined UTF-8 string, lowercase hex.
 */
import { createHash, timingSafeEqual } from "node:crypto";

const sha512 = (s: string): string => createHash("sha512").update(s, "utf8").digest("hex");

export interface PayURequestFields {
  key: string;
  txnid: string;
  amount: string;
  productinfo: string;
  firstname: string;
  email: string;
  udf1?: string;
  udf2?: string;
  udf3?: string;
  udf4?: string;
  udf5?: string;
}

/** sha512(key|txnid|amount|productinfo|firstname|email|udf1|udf2|udf3|udf4|udf5||||||SALT) */
export function payuRequestHash(f: PayURequestFields, salt: string): string {
  return sha512(
    [f.key, f.txnid, f.amount, f.productinfo, f.firstname, f.email, f.udf1 ?? "", f.udf2 ?? "", f.udf3 ?? "", f.udf4 ?? "", f.udf5 ?? "", "", "", "", "", "", salt].join("|"),
  );
}

/**
 * Reverse hash PayU sends to surl/furl and in payment webhooks:
 * sha512(SALT|status||||||udf5|udf4|udf3|udf2|udf1|email|firstname|productinfo|amount|txnid|key),
 * prefixed with `additionalCharges|` when PayU added charges, and with `|splitInfo` after status for split payments.
 */
export function payuResponseHash(r: Record<string, string | undefined>, salt: string): string {
  const v = (k: string) => r[k] ?? "";
  const charges = v("additionalCharges") || v("additional_charges");
  const parts = [
    salt,
    v("status"),
    ...(v("splitInfo") ? [v("splitInfo")] : []),
    "", "", "", "", "",
    v("udf5"), v("udf4"), v("udf3"), v("udf2"), v("udf1"),
    v("email"), v("firstname"), v("productinfo"), v("amount"), v("txnid"), v("key"),
  ];
  return sha512((charges ? `${charges}|` : "") + parts.join("|"));
}

/** sha512(key|command|var1|salt), for the merchant postservice APIs (verify_payment). */
export function payuCommandHash(key: string, command: string, var1: string, salt: string): string {
  return sha512([key, command, var1, salt].join("|"));
}

/** Constant-time comparison of two hex hashes (case-insensitive). */
export function sameHash(a: string, b: string): boolean {
  const x = Buffer.from(a.trim().toLowerCase());
  const y = Buffer.from(b.trim().toLowerCase());
  return x.length === y.length && x.length > 0 && timingSafeEqual(x, y);
}

/** 49900 → "499.00" (PayU wants rupees with two decimals, and hashes the string exactly as sent). */
export function paiseToPayUAmount(paise: number): string {
  if (!Number.isInteger(paise) || paise < 0) throw new Error("Amount must be a whole number of paise");
  return `${Math.floor(paise / 100)}.${String(paise % 100).padStart(2, "0")}`;
}

/** "499.00" / "499" / "499.5" → 49900 / 49900 / 49950. NaN for anything else. */
export function payuAmountToPaise(amount: string): number {
  const m = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(amount.trim());
  if (!m) return Number.NaN;
  return Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0"));
}

/**
 * PayU form values are pipe-joined for hashing, so they must never contain "|". Kept to plain ASCII
 * letters, digits and simple punctuation so the hash PayU computes always matches ours.
 */
export function payuText(value: string, maxLength: number, fallback: string): string {
  const clean = value
    .normalize("NFKD")
    .replace(/[^A-Za-z0-9 .,'@_-]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength)
    .trim();
  return clean || fallback;
}
