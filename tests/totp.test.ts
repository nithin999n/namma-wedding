import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import {
  base32Decode, base32Encode, decryptSecret, encryptSecret, hashBackupCode, matchTotp, newBackupCodes, newTotpSecret, otpauthUri, parseEncryptionKey, totpCode, totpStep,
} from "../src/server/auth/totp";

// RFC 6238 appendix B, SHA-1: the last 6 of the 8 digits given there.
const RFC_SECRET = base32Encode(Buffer.from("12345678901234567890"));
const at = (seconds: number) => seconds * 1000;

test("matches the RFC 6238 test vectors", () => {
  for (const [t, code] of [[59, "287082"], [1111111109, "081804"], [1111111111, "050471"], [1234567890, "005924"], [2000000000, "279037"]] as const) {
    assert.equal(totpCode(RFC_SECRET, totpStep(at(t))), code);
  }
});

test("base32 round-trips", () => {
  for (const n of [1, 5, 10, 20]) {
    const b = randomBytes(n);
    assert.deepEqual(Buffer.from(base32Decode(base32Encode(b))), b);
  }
});

test("accepts one step either side, nothing further", () => {
  const s = newTotpSecret();
  const now = at(1_800_000_000);
  const step = totpStep(now);
  for (const d of [-1, 0, 1]) assert.equal(matchTotp(s, totpCode(s, step + d), now), step + d);
  for (const d of [-3, 3]) assert.equal(matchTotp(s, totpCode(s, step + d), now), null);
});

test("the secret opens only with the same key and the same owner", () => {
  const key = randomBytes(32);
  const boxed = encryptSecret("JBSWY3DPEHPK3PXP", key, "user-1");
  assert.ok(!boxed.includes("JBSWY3DP"));
  assert.equal(decryptSecret(boxed, key, "user-1"), "JBSWY3DPEHPK3PXP");
  assert.throws(() => decryptSecret(boxed, key, "user-2"));
  assert.throws(() => decryptSecret(boxed, randomBytes(32), "user-1"));
});

test("encryption key: 64 hex characters or base64 of 32 bytes only", () => {
  const key = randomBytes(32);
  assert.deepEqual(parseEncryptionKey(key.toString("hex")), key);
  assert.deepEqual(parseEncryptionKey(key.toString("base64")), key);
  for (const bad of [undefined, "", "short", randomBytes(16).toString("hex")]) assert.equal(parseEncryptionKey(bad), null);
});

test("ten different backup codes, hashed with the key, typed any way", () => {
  const codes = newBackupCodes();
  assert.equal(new Set(codes).size, 10);
  const key = randomBytes(32);
  assert.equal(hashBackupCode(codes[0]!, key), hashBackupCode(` ${codes[0]!.toLowerCase().replace("-", " ")} `, key));
  assert.notEqual(hashBackupCode(codes[0]!, key), hashBackupCode(codes[0]!, randomBytes(32)));
  assert.ok(!hashBackupCode(codes[0]!, key).includes(codes[0]!));
});

test("the QR link names the site and the login", () => {
  const u = new URL(otpauthUri("admin@example.test", "JBSWY3DPEHPK3PXP"));
  assert.equal(u.protocol, "otpauth:");
  assert.equal(u.searchParams.get("secret"), "JBSWY3DPEHPK3PXP");
  assert.ok(decodeURIComponent(u.pathname).includes("admin@example.test"));
});
