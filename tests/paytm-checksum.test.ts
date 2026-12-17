/**
 * Unit tests: Paytm checksums (through Paytm's official "paytmchecksum" library) and amount handling.
 * The library's output is also checked against an independent implementation of Paytm's documented
 * scheme (SHA-256 of "<data>|<4-char salt>", plus the salt, AES-128-CBC with IV "@@@@&&&&####$$$$").
 * Run with `npm test`.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createDecipheriv, createHash } from "node:crypto";
import {
  paiseToPaytmAmount,
  paytmAmountToPaise,
  signPaytmBody,
  signPaytmFields,
  verifyPaytmFields,
  verifyPaytmResponse,
} from "../src/server/providers/payment/paytm-checksum";

// A made-up 16-character key (Paytm merchant keys are 16 characters). Not a real key.
const KEY = "TestKey_0123456#";
const OTHER_KEY = "OtherKey_987654#";

/** Independent decode of a Paytm checksum: returns [hash, salt]. */
function decode(checksum: string, key: string): [string, string] {
  const d = createDecipheriv("aes-128-cbc", Buffer.from(key, "utf8"), Buffer.from("@@@@&&&&####$$$$", "utf8"));
  const plain = Buffer.concat([d.update(Buffer.from(checksum, "base64")), d.final()]).toString("latin1");
  return [plain.slice(0, -4), plain.slice(-4)];
}
const sha256 = (s: string) => createHash("sha256").update(s, "utf8").digest("hex");

const callback = {
  ORDERID: "cmorder0000000000000000001",
  MID: "TESTMI00000000000001",
  TXNID: "20261217111212800110168000000001",
  TXNAMOUNT: "1.00",
  PAYMENTMODE: "UPI",
  CURRENCY: "INR",
  TXNDATE: "2026-12-17 15:13:02.0",
  STATUS: "TXN_SUCCESS",
  RESPCODE: "01",
  RESPMSG: "Txn Success",
  GATEWAYNAME: "PPBLC",
  BANKTXNID: "634912345678",
  BANKNAME: "",
};

describe("Paytm JSON body signature", () => {
  it("is AES(sha256(body|salt)+salt) over the exact JSON text", async () => {
    const body = JSON.stringify({ mid: "M", orderId: "O1" });
    const sig = await signPaytmBody(body, KEY);
    const [hash, salt] = decode(sig, KEY);
    assert.equal(salt.length, 4);
    assert.equal(hash, sha256(`${body}|${salt}`));
  });

  it("uses a fresh salt each time", async () => {
    const body = JSON.stringify({ mid: "M", orderId: "O1" });
    assert.notEqual(await signPaytmBody(body, KEY), await signPaytmBody(body, KEY));
  });
});

describe("Paytm callback / webhook CHECKSUMHASH", () => {
  it("covers every other field, sorted by name and joined with |", async () => {
    const sum = await signPaytmFields(callback, KEY);
    const [hash, salt] = decode(sum, KEY);
    const joined = Object.keys(callback)
      .sort()
      .map((k) => callback[k as keyof typeof callback])
      .join("|");
    assert.equal(hash, sha256(`${joined}|${salt}`));
  });

  it("accepts a correctly signed post", async () => {
    const CHECKSUMHASH = await signPaytmFields(callback, KEY);
    assert.equal(verifyPaytmFields({ ...callback, CHECKSUMHASH }, KEY), true);
  });

  it("refuses a changed amount, status or order, and a wrong key", async () => {
    const CHECKSUMHASH = await signPaytmFields(callback, KEY);
    assert.equal(verifyPaytmFields({ ...callback, TXNAMOUNT: "1815.00", CHECKSUMHASH }, KEY), false);
    assert.equal(verifyPaytmFields({ ...callback, STATUS: "TXN_FAILURE", CHECKSUMHASH }, KEY), false);
    assert.equal(verifyPaytmFields({ ...callback, ORDERID: "another", CHECKSUMHASH }, KEY), false);
    assert.equal(verifyPaytmFields({ ...callback, EXTRA: "x", CHECKSUMHASH }, KEY), false);
    assert.equal(verifyPaytmFields({ ...callback, CHECKSUMHASH }, OTHER_KEY), false);
  });

  it("never throws on missing or garbage checksums", () => {
    assert.equal(verifyPaytmFields({ ...callback }, KEY), false);
    assert.equal(verifyPaytmFields({ ...callback, CHECKSUMHASH: "" }, KEY), false);
    assert.equal(verifyPaytmFields({ ...callback, CHECKSUMHASH: "not base64 at all !!" }, KEY), false);
    assert.equal(verifyPaytmFields({ ...callback, CHECKSUMHASH: "AAAA" }, KEY), false);
    assert.equal(verifyPaytmFields({ ...callback, CHECKSUMHASH: "A".repeat(5000) }, KEY), false);
  });
});

describe("Paytm response signature (head.signature over body)", () => {
  it("verifies against the raw body text or the parsed body", async () => {
    const body = { resultInfo: { resultStatus: "S", resultCode: "0000", resultMsg: "Success" }, txnToken: "tok" };
    const bodyText = JSON.stringify(body);
    const signature = await signPaytmBody(bodyText, KEY);
    const raw = `{"head":{"responseTimestamp":"1","version":"v1","signature":"${signature}"},"body":${bodyText}}`;
    assert.equal(verifyPaytmResponse(raw, JSON.parse(raw).body, signature, KEY), true);
    // Paytm escaping "/" as "\/" changes the raw text but not the parsed value.
    const escaped = { ...body, txnToken: "a/b" };
    const escapedText = JSON.stringify(escaped).replace("a/b", "a\\/b");
    const sig2 = await signPaytmBody(escapedText, KEY);
    const raw2 = `{"head":{"signature":"${sig2}"},"body":${escapedText}}`;
    assert.equal(verifyPaytmResponse(raw2, JSON.parse(raw2).body, sig2, KEY), true);
    assert.equal(verifyPaytmResponse(raw, { ...body, txnToken: "other" }, signature, OTHER_KEY), false);
    assert.equal(verifyPaytmResponse(raw, body, undefined, KEY), false);
  });
});

describe("Paytm amounts", () => {
  it("formats paise as rupees with two decimals", () => {
    assert.equal(paiseToPaytmAmount(100), "1.00");
    assert.equal(paiseToPaytmAmount(181500), "1815.00");
    assert.equal(paiseToPaytmAmount(5), "0.05");
    assert.throws(() => paiseToPaytmAmount(1.5));
    assert.throws(() => paiseToPaytmAmount(-100));
  });

  it("reads Paytm amounts exactly, refusing anything odd", () => {
    assert.equal(paytmAmountToPaise("1.00"), 100);
    assert.equal(paytmAmountToPaise("1"), 100);
    assert.equal(paytmAmountToPaise("1815.5"), 181550);
    for (const bad of ["", "-1.00", "1.001", "1e3", "abc", "1,815.00"]) assert.ok(Number.isNaN(paytmAmountToPaise(bad)), bad);
  });
});
