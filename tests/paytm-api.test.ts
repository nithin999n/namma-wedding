/** Unit tests: Paytm host choice (PAYTM_HOST) and the signed request format. Run with `npm test`. */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { describePaytmResponse, paytmSignedRequest, resolvePaytmHost } from "../src/server/providers/payment/paytm-api";
import { verifyPaytmResponse } from "../src/server/providers/payment/paytm-checksum";

const KEY = "TestKey_0123456#"; // made up, 16 characters

describe("Paytm host (PAYTM_HOST)", () => {
  it("defaults to the paytmpayments.com hosts", () => {
    assert.equal(resolvePaytmHost("test"), "https://securestage.paytmpayments.com");
    assert.equal(resolvePaytmHost("live"), "https://secure.paytmpayments.com");
  });

  it("accepts other Paytm hosts that match the mode", () => {
    assert.equal(resolvePaytmHost("test", "https://securegw-stage.paytm.in/"), "https://securegw-stage.paytm.in");
    assert.equal(resolvePaytmHost("test", "https://securegw-stage.paytmpayments.in"), "https://securegw-stage.paytmpayments.in");
    assert.equal(resolvePaytmHost("live", "https://securegw.paytm.in"), "https://securegw.paytm.in");
  });

  it("refuses non-Paytm, http, paths and staging/live mix-ups", () => {
    for (const bad of [
      "http://securestage.paytmpayments.com",
      "https://evil.example.com",
      "https://paytm.in.evil.com",
      "https://securestage.paytmpayments.com/theia",
      "not a url",
    ]) {
      assert.throws(() => resolvePaytmHost("test", bad), Error, bad);
    }
    assert.throws(() => resolvePaytmHost("live", "https://securestage.paytmpayments.com"), /staging host/);
    assert.throws(() => resolvePaytmHost("test", "https://secure.paytmpayments.com"), /production host/);
  });
});

describe("Paytm signed request", () => {
  it("puts mid and orderId in the query and signs the exact body text", async () => {
    const body = { requestType: "Payment", mid: "M1", orderId: "O1" };
    const r = await paytmSignedRequest("https://securestage.paytmpayments.com", "/theia/api/v1/initiateTransaction", body, KEY, { mid: "M1", orderId: "O1" });
    assert.equal(r.url, "https://securestage.paytmpayments.com/theia/api/v1/initiateTransaction?mid=M1&orderId=O1");
    assert.equal(r.bodyJson, JSON.stringify(body));
    const parsed = JSON.parse(r.payload) as { body: unknown; head: { signature: string } };
    assert.deepEqual(Object.keys(parsed), ["body", "head"]);
    assert.deepEqual(parsed.body, body);
    assert.equal(parsed.head.signature, r.signature);
    assert.ok(verifyPaytmResponse(r.payload, parsed.body, r.signature, KEY));
  });

  it("describes a response without the key, the full MID or signatures", () => {
    const mid = "scZJAB12345678904056";
    const text = `{"head":{"signature":"SECRETSIG"},"body":{"mid":"${mid}","x":"${KEY}"}}`;
    const out = describePaytmResponse({ status: 200, headers: new Headers({ "akamai-grn": "0.1.2", "set-cookie": "a=b" }) }, text, mid, KEY);
    assert.ok(out.includes("HTTP 200") && out.includes("akamai-grn: 0.1.2"));
    assert.ok(!out.includes(KEY) && !out.includes(mid) && !out.includes("SECRETSIG") && !out.includes("set-cookie"));
  });
});
