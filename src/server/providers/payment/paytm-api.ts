/**
 * Paytm hosts and signed JSON requests. Pure (no env, no "server-only") so the app and the diagnostic command
 * (`npm run paytm:check`) send byte-for-byte the same request.
 *
 * Request format (paytmpayments.com/docs: Initiate Transaction, Transaction Status v3):
 *   POST {host}{path}?mid=…&orderId=…            (Initiate Transaction; the status API has no query)
 *   Content-Type: application/json
 *   {"body":{…},"head":{"signature":"…"}}        signature = Paytm checksum of the "body" JSON text exactly as sent
 */
import { signPaytmBody } from "./paytm-checksum";

/** Default hosts per paytmpayments.com/docs (accounts on dashboard.paytmpayments.com). */
export const PAYTM_DEFAULT_HOSTS = { test: "https://securestage.paytmpayments.com", live: "https://secure.paytmpayments.com" } as const;

/** Paytm's own domains: PAYTM_HOST must be on one of them (the CSP form-action allows the same). */
const PAYTM_DOMAIN = /(^|\.)(paytmpayments\.com|paytmpayments\.in|paytm\.in)$/i;

/**
 * The base URL to use. PAYTM_HOST overrides the default (e.g. the older https://securegw-stage.paytm.in), but must be
 * https on a Paytm domain, and a staging host only goes with test mode (and a production host with live mode).
 */
export function resolvePaytmHost(mode: "test" | "live", override?: string): string {
  if (!override) return PAYTM_DEFAULT_HOSTS[mode];
  let url: URL;
  try {
    url = new URL(override);
  } catch {
    throw new Error("PAYTM_HOST must be a URL like https://securestage.paytmpayments.com");
  }
  if (url.protocol !== "https:" || !PAYTM_DOMAIN.test(url.hostname) || url.pathname.replace(/\/+$/, "") !== "" || url.search) {
    throw new Error("PAYTM_HOST must be https://<host> on paytmpayments.com, paytmpayments.in or paytm.in, with no path");
  }
  const staging = /stage/i.test(url.hostname);
  if (staging !== (mode === "test")) {
    throw new Error(`PAYTM_HOST ${url.hostname} is a ${staging ? "staging" : "production"} host but PAYTM_MODE is "${mode}"`);
  }
  return url.origin;
}

export interface PaytmSignedRequest {
  url: string;
  /** The "body" object's JSON text, exactly as signed and sent. */
  bodyJson: string;
  /** The full request text: {"body":…,"head":{"signature":…}}. */
  payload: string;
  signature: string;
}

/** Builds and signs one JSON API request. */
export async function paytmSignedRequest(
  host: string,
  path: string,
  body: Record<string, unknown>,
  merchantKey: string,
  query?: { mid: string; orderId: string },
): Promise<PaytmSignedRequest> {
  const bodyJson = JSON.stringify(body);
  const signature = await signPaytmBody(bodyJson, merchantKey);
  const qs = query ? `?mid=${encodeURIComponent(query.mid)}&orderId=${encodeURIComponent(query.orderId)}` : "";
  return { url: `${host}${path}${qs}`, bodyJson, payload: `{"body":${bodyJson},"head":{"signature":${JSON.stringify(signature)}}}`, signature };
}

export const PAYTM_REQUEST_HEADERS = { "content-type": "application/json", accept: "application/json" } as const;

/** Response headers worth sending to Paytm support (request IDs, timing, edge). Never cookies. */
const SUPPORT_HEADERS = ["date", "content-type", "server", "akamai-grn", "x-envoy-upstream-service-time", "x-request-id", "x-paytm-request-id", "x-amzn-requestid"];

/**
 * A one-line, secret-free description of a Paytm response for logs / support: HTTP status, useful headers and the
 * body text. The MID is masked (Paytm support can match the order ID and time); the key and signatures never appear.
 */
export function describePaytmResponse(res: { status: number; headers: Headers }, text: string, mid: string, merchantKey: string): string {
  const headers = SUPPORT_HEADERS.flatMap((h) => {
    const v = res.headers.get(h);
    return v ? [`${h}: ${v}`] : [];
  }).join("; ");
  const body = redact(text, mid, merchantKey)
    .replace(/"signature"\s*:\s*"[^"]*"/g, '"signature":"<signature>"')
    .slice(0, 2000);
  return `HTTP ${res.status} | ${headers} | body: ${body}`;
}

export function maskMid(mid: string): string {
  return mid.length > 8 ? `${mid.slice(0, 4)}…${mid.slice(-4)}` : "<MID>";
}

function redact(text: string, mid: string, merchantKey: string): string {
  let out = text;
  if (merchantKey) out = out.split(merchantKey).join("<KEY>");
  if (mid) out = out.split(mid).join(maskMid(mid));
  return out;
}
