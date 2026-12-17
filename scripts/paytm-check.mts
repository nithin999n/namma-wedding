/**
 * Paytm connection check: sends ONE Initiate Transaction (₹1, never paid) and one Transaction Status call with the
 * keys in .env, built by the same code the app uses, and prints a report to send to Paytm support.
 *
 *   npm run paytm:check                 # the configured host (PAYTM_HOST, or the default for PAYTM_MODE)
 *   npm run paytm:check -- --all        # every known Paytm host for PAYTM_MODE
 *   npm run paytm:check -- --show-mid   # print the MID in full (Paytm support needs it; it is not a secret)
 *
 * Never prints the merchant key or the signature. Exit code 0 when a host returned a txnToken.
 */
import "dotenv/config";
import { createDecipheriv, createHash } from "node:crypto";
import { describePaytmResponse, maskMid, PAYTM_REQUEST_HEADERS, paytmSignedRequest, resolvePaytmHost } from "../src/server/providers/payment/paytm-api";

const KNOWN_HOSTS = {
  test: ["https://securestage.paytmpayments.com", "https://securegw-stage.paytm.in", "https://securegw-stage.paytmpayments.in"],
  live: ["https://secure.paytmpayments.com", "https://securegw.paytm.in"],
} as const;

const args = new Set(process.argv.slice(2));
const mid = process.env.PAYTM_MID ?? "";
const key = process.env.PAYTM_MERCHANT_KEY ?? "";
const website = process.env.PAYTM_WEBSITE ?? "";
const mode = process.env.PAYTM_MODE === "live" ? "live" : "test";
if (!mid || !key || !website) {
  console.error("Set PAYTM_MID, PAYTM_MERCHANT_KEY and PAYTM_WEBSITE in .env first.");
  process.exit(1);
}
const showMid = args.has("--show-mid");
const midOut = (s: string) => (showMid ? s : s.split(mid).join(maskMid(mid)));
const callbackUrl = `${(process.env.APP_URL ?? "https://nammawedding.com").replace(/\/+$/, "")}/api/v1/payments/return/paytm`;

/** Independent check that the signature is Paytm's checksum of exactly this text (AES-128-CBC, fixed IV, 4-char salt). */
function signatureCovers(text: string, signature: string): boolean {
  const d = createDecipheriv("aes-128-cbc", Buffer.from(key, "utf8"), Buffer.from("@@@@&&&&####$$$$", "utf8"));
  const plain = Buffer.concat([d.update(Buffer.from(signature, "base64")), d.final()]).toString("latin1");
  const salt = plain.slice(-4);
  return plain.slice(0, -4) === createHash("sha256").update(`${text}|${salt}`, "utf8").digest("hex");
}

const hosts = args.has("--all") ? [...KNOWN_HOSTS[mode]] : [resolvePaytmHost(mode, process.env.PAYTM_HOST || undefined)];
const istNow = () => new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "long", timeZone: "Asia/Kolkata" }).format(new Date());

console.log("Paytm connection check");
console.log(`MID ${showMid ? mid : `${maskMid(mid)} (run with --show-mid to print it in full)`} · website ${website} · mode ${mode} · key length ${Buffer.byteLength(key)} (must be 16)`);
console.log(`Callback URL sent: ${callbackUrl}`);

let ok = false;
for (const host of hosts) {
  const orderId = `NWCHECK${Date.now()}`;
  const body = {
    requestType: "Payment",
    mid,
    websiteName: website,
    orderId,
    callbackUrl,
    txnAmount: { value: "1.00", currency: "INR" },
    userInfo: { custId: "CUST_CHECK_001" },
  };
  const req = await paytmSignedRequest(host, "/theia/api/v1/initiateTransaction", body, key, { mid, orderId });
  console.log(`\n══ ${host}`);
  console.log(`Time: ${istNow()} (${new Date().toISOString()})`);
  console.log(`Request: POST ${midOut(req.url)}`);
  console.log(`Headers: ${Object.entries(PAYTM_REQUEST_HEADERS).map(([k, v]) => `${k}: ${v}`).join("; ")}`);
  console.log(`Body: ${midOut(req.payload.replace(req.signature, `<signature, ${req.signature.length} chars>`))}`);
  console.log(`Signature check: ${signatureCovers(req.bodyJson, req.signature) ? "OK, covers the exact \"body\" JSON text sent" : "MISMATCH"}`);
  try {
    const res = await fetch(req.url, { method: "POST", headers: PAYTM_REQUEST_HEADERS, body: req.payload, signal: AbortSignal.timeout(20_000) });
    const text = await res.text();
    console.log(`Initiate Transaction response: ${describePaytmResponse(res, text, showMid ? "" : mid, key)}`);
    const token = /"txnToken"\s*:\s*"[^"]+"/.test(text);
    if (token) {
      ok = true;
      console.log("RESULT: OK, Paytm returned a txnToken. This host works.");
    } else {
      console.log("RESULT: no txnToken.");
    }

    const sreq = await paytmSignedRequest(host, "/v3/order/status", { mid, orderId }, key);
    const sres = await fetch(sreq.url, { method: "POST", headers: PAYTM_REQUEST_HEADERS, body: sreq.payload, signal: AbortSignal.timeout(20_000) });
    console.log(`Transaction Status (same orderId): ${describePaytmResponse(sres, await sres.text(), showMid ? "" : mid, key)}`);
  } catch (err) {
    console.log(`Network error: ${err instanceof Error ? err.message : String(err)}`);
  }
}
process.exit(ok ? 0 : 2);
