/** Unit tests: PayU hash formulas and amount handling. Run with `npm test`. */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  paiseToPayUAmount,
  payuAmountToPaise,
  payuCommandHash,
  payuRequestHash,
  payuResponseHash,
  payuText,
  sameHash,
} from "../src/server/providers/payment/payu-hash";

const sha = (s: string) => createHash("sha512").update(s).digest("hex");
const SALT = "testSalt123";

describe("PayU request hash", () => {
  it("follows key|txnid|amount|productinfo|firstname|email|udf1..udf5||||||SALT", () => {
    const f = { key: "K", txnid: "T1", amount: "499.00", productinfo: "Gold", firstname: "Asha", email: "a@example.com" };
    assert.equal(payuRequestHash(f, SALT), sha("K|T1|499.00|Gold|Asha|a@example.com|||||||||||testSalt123"));
    assert.equal(
      payuRequestHash({ ...f, udf1: "u1", udf5: "u5" }, SALT),
      sha("K|T1|499.00|Gold|Asha|a@example.com|u1||||u5||||||testSalt123"),
    );
  });
});

describe("PayU response (reverse) hash", () => {
  const post = { key: "K", txnid: "T1", amount: "499.00", productinfo: "Gold", firstname: "Asha", email: "a@example.com", status: "success" };

  it("follows SALT|status||||||udf5|udf4|udf3|udf2|udf1|email|firstname|productinfo|amount|txnid|key", () => {
    assert.equal(payuResponseHash(post, SALT), sha("testSalt123|success|||||||||||a@example.com|Asha|Gold|499.00|T1|K"));
    assert.equal(
      payuResponseHash({ ...post, udf1: "u1", udf5: "u5" }, SALT),
      sha("testSalt123|success||||||u5||||u1|a@example.com|Asha|Gold|499.00|T1|K"),
    );
  });

  it("prefixes additional charges when present", () => {
    assert.equal(
      payuResponseHash({ ...post, additionalCharges: "10.00" }, SALT),
      sha("10.00|testSalt123|success|||||||||||a@example.com|Asha|Gold|499.00|T1|K"),
    );
  });

  it("changes when status or amount is tampered with", () => {
    const good = payuResponseHash(post, SALT);
    assert.notEqual(payuResponseHash({ ...post, status: "failure" }, SALT), good);
    assert.notEqual(payuResponseHash({ ...post, amount: "1.00" }, SALT), good);
    assert.notEqual(payuResponseHash(post, "otherSalt"), good);
  });
});

describe("PayU command hash and comparison", () => {
  it("follows key|command|var1|salt", () => {
    assert.equal(payuCommandHash("K", "verify_payment", "T1", SALT), sha("K|verify_payment|T1|testSalt123"));
  });
  it("compares hashes safely", () => {
    const h = sha("x");
    assert.ok(sameHash(h, h.toUpperCase()));
    assert.ok(!sameHash(h, sha("y")));
    assert.ok(!sameHash("", ""));
    assert.ok(!sameHash(h, h.slice(0, 10)));
  });
});

describe("PayU amounts and text", () => {
  it("converts paise to a two-decimal rupee string and back", () => {
    assert.equal(paiseToPayUAmount(49900), "499.00");
    assert.equal(paiseToPayUAmount(105), "1.05");
    assert.equal(paiseToPayUAmount(0), "0.00");
    assert.throws(() => paiseToPayUAmount(1.5));
    assert.equal(payuAmountToPaise("499.00"), 49900);
    assert.equal(payuAmountToPaise("499"), 49900);
    assert.equal(payuAmountToPaise("499.5"), 49950);
    assert.ok(Number.isNaN(payuAmountToPaise("₹499")));
    assert.ok(Number.isNaN(payuAmountToPaise("499,00")));
    assert.ok(Number.isNaN(payuAmountToPaise("")));
  });
  it("never lets a pipe or odd characters into hashed fields", () => {
    assert.equal(payuText("Gold | Plan", 50, "x"), "Gold Plan");
    assert.equal(payuText("Ramé", 50, "x"), "Rame");
    assert.equal(payuText("ರಮೇಶ್", 50, "Member"), "Member");
    assert.equal(payuText("A".repeat(80), 60, "x").length, 60);
  });
});
