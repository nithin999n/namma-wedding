import "server-only";
import { createHash, randomBytes } from "node:crypto";
import type { NextRequest, NextResponse } from "next/server";
import qrcode from "qrcode-generator";
import { db } from "@/server/db";
import { env } from "@/server/env";
import { AppError, getClientIp } from "@/server/http";
import { ErrorCode } from "@/lib/api-types";
import { FRESH_CODE_HEADER } from "@/lib/admin-rules";
import type { AuthUser } from "@/server/auth/session";
import type { RequestInfo } from "@/server/request-info";
import {
  decryptSecret, encryptSecret, hashBackupCode, matchTotp, newBackupCodes, newTotpSecret, normalizeBackupCode, otpauthUri, parseEncryptionKey,
} from "@/server/auth/totp";
import { clearRateLimit, enforceRateLimits, RateRules } from "@/server/services/rate-limit.service";
import { adminLogCreate, logAdminAction } from "@/server/services/admin-log.service";
import { notifyTeam } from "@/server/services/admin-notification.service";
import { sendNotification } from "@/server/providers/email";
import { adminNewDeviceEmail, twoFactorResetEmail } from "@/server/emails/notification-emails";
import { Prisma } from "@/generated/prisma/client";

/**
 * The admins' second login step (Google Authenticator), backup codes, and the fresh code asked for before
 * sensitive actions. A code works once: the step of the last accepted one is stored, and it or anything older is
 * refused, whichever screen it was used on.
 */

function encryptionKey(): Buffer {
  const key = parseEncryptionKey(env().TOTP_ENCRYPTION_KEY);
  if (key) return key;
  console.error("[2fa] TOTP_ENCRYPTION_KEY is missing or not 32 bytes (64 hex characters or base64). Admins cannot log in until it is set.");
  throw new AppError(ErrorCode.INTERNAL_ERROR, "Admin sign-in is not set up on the server yet (TOTP_ENCRYPTION_KEY).", 503);
}

function openSecret(stored: string, context: string): string {
  const key = encryptionKey();
  try {
    return decryptSecret(stored, key, context);
  } catch {
    console.error("[2fa] an authenticator secret could not be opened. Was TOTP_ENCRYPTION_KEY changed? Use: npm run admin:reset-2fa -- <email>");
    throw new AppError(ErrorCode.INTERNAL_ERROR, "Your authenticator cannot be checked. Ask for it to be reset on the server.", 503);
  }
}

export async function hasTwoFactor(userId: string): Promise<boolean> {
  return (await db.adminTwoFactor.count({ where: { userId } })) > 0;
}

/** After an admin's password was accepted: a session that can do nothing but the authenticator step. */
export async function startAdminSession(userId: string, info: RequestInfo): Promise<{ sessionId: string; twoFactor: "SETUP" | "CODE" }> {
  encryptionKey(); // fail here, with a clear message, rather than on the next screen
  const s = await db.adminSession.create({ data: { userId, ip: info.ip, device: info.device }, select: { id: true } });
  return { sessionId: s.id, twoFactor: (await hasTwoFactor(userId)) ? "CODE" : "SETUP" };
}

// ─── First login: set up ─────────────────────────────────────

export interface TwoFactorSetup {
  /** The key in groups of four, to type in by hand. */
  manualKey: string;
  /** The QR code as one SVG path on a `size` × `size` grid (quiet zone included). */
  qr: { size: number; path: string };
}

function qrPath(text: string): TwoFactorSetup["qr"] {
  const q = qrcode(0, "M");
  q.addData(text);
  q.make();
  const n = q.getModuleCount();
  const margin = 4;
  let path = "";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) path += `M${x + margin} ${y + margin}h1v1h-1z`;
  return { size: n + margin * 2, path };
}

const alreadySetUp = () => new AppError(ErrorCode.CONFLICT, "An authenticator is already set up for this login. Enter its code.", 409);

/** The QR code and key for this login. Asking again shows the same one. Only possible while no authenticator is set up. */
export async function beginSetup(admin: AuthUser & { sessionId: string }): Promise<TwoFactorSetup> {
  if (await hasTwoFactor(admin.id)) throw alreadySetUp();
  const key = encryptionKey();
  const context = `setup:${admin.sessionId}`;
  await db.adminSession.updateMany({ where: { id: admin.sessionId, setupSecret: null }, data: { setupSecret: encryptSecret(newTotpSecret(), key, context) } });
  const s = await db.adminSession.findUniqueOrThrow({ where: { id: admin.sessionId }, select: { setupSecret: true } });
  const secret = openSecret(s.setupSecret!, context);
  return { manualKey: secret.match(/.{1,4}/g)!.join(" "), qr: qrPath(otpauthUri(admin.email, secret)) };
}

const wrongCode = (message = "That code is not right. Check the newest code in your authenticator app.") =>
  new AppError(ErrorCode.INVALID_OTP, message, 400, { fields: { code: message } });

const limitCodes = (userId: string, ip: string) => enforceRateLimits([[RateRules.adminCode, userId], [RateRules.adminCodeIp, ip]]);

function replaceBackupCodes(userId: string, codes: string[], key: Buffer) {
  return [
    db.adminBackupCode.deleteMany({ where: { userId } }),
    db.adminBackupCode.createMany({ data: codes.map((c) => ({ userId, codeHash: hashBackupCode(c, key) })) }),
  ];
}

/** The first right code turns the authenticator on, finishes the login and returns the backup codes (once). */
export async function finishSetup(admin: AuthUser & { sessionId: string }, code: string, info: RequestInfo): Promise<{ backupCodes: string[] }> {
  await limitCodes(admin.id, info.ip);
  const key = encryptionKey();
  const s = await db.adminSession.findUniqueOrThrow({ where: { id: admin.sessionId }, select: { setupSecret: true } });
  if (!s.setupSecret) throw new AppError(ErrorCode.CONFLICT, "Please open the setup page again.", 409);
  const secret = openSecret(s.setupSecret, `setup:${admin.sessionId}`);
  const step = matchTotp(secret, code);
  if (step === null) throw wrongCode();
  const codes = newBackupCodes();
  try {
    await db.$transaction([
      // The primary key is the user: if two setups finish at once, only the first one counts.
      db.adminTwoFactor.create({ data: { userId: admin.id, secret: encryptSecret(secret, key, admin.id), lastUsedStep: step } }),
      ...replaceBackupCodes(admin.id, codes, key),
      db.adminSession.updateMany({ where: { userId: admin.id }, data: { setupSecret: null } }),
      adminLogCreate({ adminId: admin.id, action: "TWO_FACTOR_ON", detail: info.device }),
    ]);
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") throw alreadySetUp();
    throw err;
  }
  await clearRateLimit(RateRules.adminCode, admin.id);
  return { backupCodes: codes };
}

// ─── Checking a code ─────────────────────────────────────────

/**
 * Accepts the current authenticator code or an unused backup code, each only once. Throws otherwise.
 * Both are taken with a conditional update, so two requests with the same code cannot both succeed.
 */
async function spendCode(admin: AuthUser, input: string, ip: string): Promise<"APP" | "BACKUP"> {
  await limitCodes(admin.id, ip);
  const tf = await db.adminTwoFactor.findUnique({ where: { userId: admin.id }, select: { secret: true } });
  if (!tf) throw new AppError(ErrorCode.TWO_FACTOR_REQUIRED, "Set up your authenticator first.", 403);
  const code = input.trim();

  if (/^\d{3}\s?\d{3}$/.test(code)) {
    const step = matchTotp(openSecret(tf.secret, admin.id), code.replace(/\s/g, ""));
    if (step === null) throw wrongCode();
    const { count } = await db.adminTwoFactor.updateMany({
      where: { userId: admin.id, OR: [{ lastUsedStep: null }, { lastUsedStep: { lt: step } }] },
      data: { lastUsedStep: step },
    });
    if (count !== 1) throw wrongCode("This code was already used. Wait for the next one in your app (up to 30 seconds).");
    await clearRateLimit(RateRules.adminCode, admin.id);
    return "APP";
  }

  if (normalizeBackupCode(code).length === 10) {
    const { count } = await db.adminBackupCode.updateMany({
      where: { userId: admin.id, codeHash: hashBackupCode(code, encryptionKey()), usedAt: null },
      data: { usedAt: new Date() },
    });
    if (count === 1) {
      await clearRateLimit(RateRules.adminCode, admin.id);
      await logAdminAction({ adminId: admin.id, action: "BACKUP_CODE_USED", detail: `${await backupCodesLeft(admin.id)} left` });
      return "BACKUP";
    }
    throw wrongCode("That backup code is not right, or was already used.");
  }
  throw wrongCode("Enter the 6-digit code from your app, or one of your backup codes.");
}

export const checkLoginCode = (admin: AuthUser, code: string, info: RequestInfo) => spendCode(admin, code, info.ip);

/**
 * Asked for before deleting a member, exporting data, editing plans, managing admins and resetting 2FA. The code
 * comes with the request itself (X-2FA-Code), so there is no "recently confirmed" period for anyone else to use.
 */
export async function requireFreshCode(req: NextRequest, admin: AuthUser): Promise<void> {
  const code = req.headers.get(FRESH_CODE_HEADER)?.trim();
  if (!code) throw new AppError(ErrorCode.FRESH_CODE_REQUIRED, "Enter a fresh code from your authenticator app to do this.", 403);
  await spendCode(admin, code, getClientIp(req));
}

export const backupCodesLeft = (userId: string) => db.adminBackupCode.count({ where: { userId, usedAt: null } });

// ─── Finishing the login ─────────────────────────────────────

const DEVICE_COOKIE = "nw_admin_device";
const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");

const istTime = (d: Date) => new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(d);

/** Code accepted: the session is open. Records the login, and emails the admin (and tells the team) if the browser is new. */
export async function completeAdminLogin(req: NextRequest, res: NextResponse, admin: AuthUser & { sessionId: string }, info: RequestInfo): Promise<void> {
  const now = new Date();
  await db.$transaction([
    db.adminSession.updateMany({ where: { id: admin.sessionId, verifiedAt: null }, data: { verifiedAt: now, lastActiveAt: now } }),
    db.user.update({ where: { id: admin.id }, data: { lastLoginAt: now } }),
    db.loginEvent.create({ data: { userId: admin.id, ip: info.ip, device: info.device } }),
  ]);

  const token = req.cookies.get(DEVICE_COOKIE)?.value;
  const known = token
    ? await db.adminDevice.updateMany({ where: { userId: admin.id, tokenHash: hashToken(token) }, data: { lastSeenAt: now, ip: info.ip, label: info.device } })
    : { count: 0 };
  if (known.count === 1) return;

  // Keep a token this browser already has (another admin may use the same computer).
  const value = token && /^[\w-]{43}$/.test(token) ? token : randomBytes(32).toString("base64url");
  await db.adminDevice.create({ data: { userId: admin.id, tokenHash: hashToken(value), label: info.device, ip: info.ip } });
  res.cookies.set(DEVICE_COOKIE, value, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/api/v1/auth", maxAge: 365 * 24 * 60 * 60 });
  sendNotification(adminNewDeviceEmail({ to: admin.email, name: "team", device: info.device, ip: info.ip, when: istTime(now) }));
  await notifyTeam({
    type: "ADMIN_NEW_DEVICE",
    title: `New device login: ${admin.email}`,
    body: `${info.device} · IP ${info.ip}`,
    link: "/admin/security",
    superAdminsAnd: admin.id,
  });
}

// ─── Changing or resetting ───────────────────────────────────

/** New backup codes; the old ones stop working. The route asks for a fresh code first. */
export async function regenerateBackupCodes(admin: AuthUser): Promise<{ backupCodes: string[] }> {
  const codes = newBackupCodes();
  await db.$transaction([...replaceBackupCodes(admin.id, codes, encryptionKey()), adminLogCreate({ adminId: admin.id, action: "BACKUP_CODES_NEW" })]);
  return { backupCodes: codes };
}

/** Removes an admin's authenticator and backup codes and logs them out; they set it up again at the next login. */
export async function resetTwoFactor(params: { actorId: string; userId: string; email: string }): Promise<void> {
  await db.$transaction([
    db.adminTwoFactor.deleteMany({ where: { userId: params.userId } }),
    db.adminBackupCode.deleteMany({ where: { userId: params.userId } }),
    db.adminSession.updateMany({ where: { userId: params.userId, endedAt: null }, data: { endedAt: new Date(), setupSecret: null } }),
    db.user.update({ where: { id: params.userId }, data: { tokenVersion: { increment: 1 } } }),
    adminLogCreate({ adminId: params.actorId, action: "TWO_FACTOR_RESET", targetLabel: params.email }),
  ]);
  await clearRateLimit(RateRules.adminCode, params.userId);
  sendNotification(twoFactorResetEmail({ to: params.email, name: "team" }));
}

export interface SecurityOverview {
  setUpAt: string | null;
  backupCodesLeft: number;
  devices: Array<{ id: string; label: string; ip: string | null; firstSeenAt: string; lastSeenAt: string }>;
  logins: Array<{ id: string; device: string | null; ip: string | null; createdAt: string }>;
}

/** The admin's own security page. */
export async function securityOverview(userId: string): Promise<SecurityOverview> {
  const [tf, left, devices, logins] = await Promise.all([
    db.adminTwoFactor.findUnique({ where: { userId }, select: { createdAt: true } }),
    backupCodesLeft(userId),
    db.adminDevice.findMany({ where: { userId }, orderBy: { lastSeenAt: "desc" }, take: 20 }),
    db.loginEvent.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: 20 }),
  ]);
  return {
    setUpAt: tf?.createdAt.toISOString() ?? null,
    backupCodesLeft: left,
    devices: devices.map((d) => ({ id: d.id, label: d.label ?? "Unknown device", ip: d.ip, firstSeenAt: d.firstSeenAt.toISOString(), lastSeenAt: d.lastSeenAt.toISOString() })),
    logins: logins.map((l) => ({ id: l.id, device: l.device, ip: l.ip, createdAt: l.createdAt.toISOString() })),
  };
}

