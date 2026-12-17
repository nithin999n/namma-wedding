/**
 * Paytm checksums through Paytm's official library (npm "paytmchecksum": SHA-256 + AES-128-CBC with the
 * merchant key and a random 4-character salt). Pure functions (no env, no I/O) so they can be unit-tested.
 *
 * - JSON APIs (Initiate Transaction, Transaction Status): the signature covers the request's `body`,
 *   serialised exactly as it is sent.
 * - Form posts (callback to callbackUrl, payment-status webhook): CHECKSUMHASH covers every other field,
 *   sorted by name and joined with "|".
 */
import PaytmChecksum from "paytmchecksum";

/** Signs the exact JSON text of a request body. Send `{"body":<that text>,"head":{"signature":…}}`. */
export function signPaytmBody(bodyJson: string, merchantKey: string): Promise<string> {
  return PaytmChecksum.generateSignature(bodyJson, merchantKey);
}

/** Signs form fields (used by tests and the stand-in gateway to play Paytm's part). */
export function signPaytmFields(fields: Record<string, string>, merchantKey: string): Promise<string> {
  return PaytmChecksum.generateSignature({ ...fields }, merchantKey);
}

/** True when CHECKSUMHASH matches the other fields. Never throws (a forged checksum just fails). */
export function verifyPaytmFields(fields: Record<string, string>, merchantKey: string): boolean {
  const checksum = fields.CHECKSUMHASH;
  if (!checksum || checksum.length > 512) return false;
  const rest: Record<string, string> = {};
  for (const [k, v] of Object.entries(fields)) if (k !== "CHECKSUMHASH") rest[k] = v;
  return safeVerify(rest, merchantKey, checksum);
}

/**
 * Checks the signature Paytm puts in a JSON response's head. It covers the response body as Paytm wrote it,
 * so both the raw text of `"body":{…}` and a re-serialisation of the parsed body are tried.
 */
export function verifyPaytmResponse(rawText: string, parsedBody: unknown, signature: string | undefined, merchantKey: string): boolean {
  if (!signature || signature.length > 512) return false;
  const candidates = [JSON.stringify(parsedBody)];
  const raw = rawBodyText(rawText);
  if (raw) candidates.push(raw);
  return candidates.some((c) => safeVerify(c, merchantKey, signature));
}

/** The raw text of the top-level "body" object in `{"head":{…},"body":{…}}` (or with body first). */
function rawBodyText(text: string): string | null {
  const at = text.indexOf('"body"');
  if (at < 0) return null;
  const start = text.indexOf("{", at);
  if (start < 0) return null;
  let depth = 0;
  let inString = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (ch === "\\") i++;
      else if (ch === '"') inString = false;
    } else if (ch === '"') inString = true;
    else if (ch === "{") depth++;
    else if (ch === "}" && --depth === 0) return text.slice(start, i + 1);
  }
  return null;
}

function safeVerify(params: string | Record<string, string>, merchantKey: string, checksum: string): boolean {
  try {
    // The library console.logs a "bad decrypt" error for a forged checksum; silence it so attackers cannot flood logs.
    const log = console.log;
    console.log = () => {};
    try {
      return PaytmChecksum.verifySignature(params, merchantKey, checksum) === true;
    } finally {
      console.log = log;
    }
  } catch {
    return false;
  }
}

/** 100 → "1.00" (Paytm wants rupees with two decimals). */
export function paiseToPaytmAmount(paise: number): string {
  if (!Number.isInteger(paise) || paise < 0) throw new Error("Amount must be a whole number of paise");
  return `${Math.floor(paise / 100)}.${String(paise % 100).padStart(2, "0")}`;
}

/** "1.00" / "1" / "1.5" → 100 / 100 / 150. NaN for anything else (including negative or 3-decimal amounts). */
export function paytmAmountToPaise(amount: string): number {
  const m = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(amount.trim());
  if (!m) return Number.NaN;
  return Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0"));
}
