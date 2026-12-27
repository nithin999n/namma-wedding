import { createCipheriv, createDecipheriv, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

/**
 * Google Authenticator codes (TOTP, RFC 6238: SHA-1, 6 digits, 30 seconds) and how their secrets are stored.
 * Free of `server-only` and Prisma so the reset command and the tests can use it too.
 */

export const TOTP_STEP_SECONDS = 30;
/** Accept the previous and next code as well, for phones whose clock is a little off. */
const WINDOW = 1;
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

// ─── Codes ───────────────────────────────────────────────────

export function base32Encode(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const b of bytes) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
    value &= (1 << bits) - 1;
  }
  return bits > 0 ? out + ALPHABET[(value << (5 - bits)) & 31] : out;
}

export function base32Decode(text: string): Buffer {
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const c of text.toUpperCase().replace(/[\s=]/g, "")) {
    const i = ALPHABET.indexOf(c);
    if (i < 0) throw new Error("Not a base32 secret");
    value = (value << 5) | i;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
    value &= (1 << bits) - 1;
  }
  return Buffer.from(out);
}

/** A new 160-bit secret, as the base32 text authenticator apps accept. */
export const newTotpSecret = (): string => base32Encode(randomBytes(20));

export const totpStep = (now = Date.now()): number => Math.floor(now / 1000 / TOTP_STEP_SECONDS);

/** The 6-digit code of one 30-second step. */
export function totpCode(secret: string, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac("sha1", base32Decode(secret)).update(counter).digest();
  const offset = mac[mac.length - 1]! & 15;
  return String((mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

/** The step a code belongs to (now, or one step either side), or null if it is wrong. */
export function matchTotp(secret: string, code: string, now = Date.now()): number | null {
  if (!/^\d{6}$/.test(code)) return null;
  const given = Buffer.from(code);
  const current = totpStep(now);
  let found: number | null = null;
  // Always checks every step, so the time taken says nothing about which one matched.
  for (let step = current - WINDOW; step <= current + WINDOW; step++) {
    if (timingSafeEqual(Buffer.from(totpCode(secret, step)), given)) found = step;
  }
  return found;
}

/** What the QR code contains. */
export function otpauthUri(email: string, secret: string): string {
  const issuer = "Nammawedding Admin";
  return `otpauth://totp/${encodeURIComponent(`${issuer}:${email}`)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=${TOTP_STEP_SECONDS}`;
}

// ─── Encryption ──────────────────────────────────────────────

/** TOTP_ENCRYPTION_KEY: 32 random bytes, as 64 hex characters or base64. Null when missing or the wrong length. */
export function parseEncryptionKey(value: string | undefined): Buffer | null {
  const v = value?.trim() ?? "";
  const key = /^[0-9a-f]{64}$/i.test(v) ? Buffer.from(v, "hex") : Buffer.from(v, "base64");
  return key.length === 32 ? key : null;
}

/** AES-256-GCM. `context` (the user or session id) is authenticated, so a value copied to another row will not open. */
export function encryptSecret(secret: string, key: Buffer, context: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, iv);
  c.setAAD(Buffer.from(context));
  const data = Buffer.concat([c.update(secret, "utf8"), c.final()]);
  return ["v1", iv.toString("base64url"), c.getAuthTag().toString("base64url"), data.toString("base64url")].join(".");
}

/** Throws if the key is not the one it was encrypted with, or the value was changed. */
export function decryptSecret(stored: string, key: Buffer, context: string): string {
  const [version, iv, tag, data] = stored.split(".");
  if (version !== "v1" || !iv || !tag || !data) throw new Error("Unknown secret format");
  const d = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"), { authTagLength: 16 });
  d.setAAD(Buffer.from(context));
  d.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([d.update(Buffer.from(data, "base64url")), d.final()]).toString("utf8");
}

// ─── Backup codes ────────────────────────────────────────────

export const BACKUP_CODE_COUNT = 10;
/** No 0/O, 1/I/L: they are read from paper. */
const BACKUP_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

/** Ten codes like "K7QMP-2XWRA" (about 49 bits each). */
export function newBackupCodes(): string[] {
  const part = () => Array.from({ length: 5 }, () => BACKUP_ALPHABET[randomInt(BACKUP_ALPHABET.length)]).join("");
  const codes = new Set<string>();
  while (codes.size < BACKUP_CODE_COUNT) codes.add(`${part()}-${part()}`);
  return [...codes];
}

/** Letters and digits only, upper case: "k7qmp 2xwra" and "K7QMP-2XWRA" are the same code. */
export const normalizeBackupCode = (code: string): string => code.toUpperCase().replace(/[^A-Z0-9]/g, "");

/** Keyed hash, so the stored value is useless without TOTP_ENCRYPTION_KEY. */
export function hashBackupCode(code: string, key: Buffer): string {
  return createHmac("sha256", key).update(`backup-code:${normalizeBackupCode(code)}`).digest("hex");
}
