/**
 * Throwaway admins for the e2e suites. The real admin's authenticator is never touched: each suite gets its own
 * super admin (or admin), logged in with password + authenticator code through the real API, and removed at the end.
 */
import "dotenv/config";
import { randomBytes, randomInt } from "node:crypto";
import bcrypt from "bcryptjs";
import { db } from "../../src/server/db";
import { encryptSecret, newTotpSecret, parseEncryptionKey, totpCode, totpStep } from "../../src/server/auth/totp";

const BASE = process.env.BASE_URL ?? "http://localhost:3100";
const PASSWORD = "Test-Admin-12345";
const started = new Date();
const admins = new Map<string, { id: string; secret: string }>(); // by cookie
const ids: string[] = [];

export interface TestAdmin {
  id: string;
  email: string;
  password: string;
  secret: string;
  cookie: string;
}

/** The code the app would show now. The last used step is forgotten first, so tests need not wait 30 seconds between codes. */
export async function currentCode(a: { id: string; secret: string }): Promise<string> {
  await db.adminTwoFactor.updateMany({ where: { userId: a.id }, data: { lastUsedStep: null } });
  return totpCode(a.secret, totpStep(Date.now()));
}

const cookieOf = (res: Response, name: string) => res.headers.getSetCookie().find((c) => c.startsWith(`${name}=`))?.split(";")[0] ?? null;

/** Password step only. */
export async function passwordStep(email: string, password: string, headers: Record<string, string> = {}): Promise<{ status: number; cookie: string | null; twoFactor: string | null }> {
  const res = await fetch(`${BASE}/api/v1/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": `198.51.100.${randomInt(20, 250)}`, ...headers },
    body: JSON.stringify({ email, password }),
  });
  const json = (await res.json()) as { data: { twoFactor?: string } | null };
  return { status: res.status, cookie: res.headers.getSetCookie()[0]?.split(";")[0] ?? null, twoFactor: json.data?.twoFactor ?? null };
}

export async function verifyStep(cookie: string, code: string, headers: Record<string, string> = {}) {
  const res = await fetch(`${BASE}/api/v1/auth/2fa/verify`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie, "x-forwarded-for": `198.51.100.${randomInt(20, 250)}`, ...headers },
    body: JSON.stringify({ code }),
  });
  const json = (await res.json()) as { error: { code: string; message: string } | null };
  return { status: res.status, error: json.error, device: cookieOf(res, "nw_admin_device") };
}

export async function makeAdmin(role: "SUPER_ADMIN" | "ADMIN" = "SUPER_ADMIN"): Promise<TestAdmin> {
  const key = parseEncryptionKey(process.env.TOTP_ENCRYPTION_KEY);
  if (!key) throw new Error("Set TOTP_ENCRYPTION_KEY in .env first (see .env.example).");
  const email = `e2e-admin-${Date.now()}-${randomBytes(2).toString("hex")}@example.test`;
  const secret = newTotpSecret();
  const u = await db.user.create({
    data: { email, passwordHash: bcrypt.hashSync(PASSWORD, 4), role, status: "ACTIVE", emailVerifiedAt: new Date() },
    select: { id: true },
  });
  ids.push(u.id);
  await db.adminTwoFactor.create({ data: { userId: u.id, secret: encryptSecret(secret, key, u.id) } });
  const cookie = await adminLogin({ id: u.id, email, password: PASSWORD, secret });
  return { id: u.id, email, password: PASSWORD, secret, cookie };
}

/** Password, then code. */
export async function adminLogin(a: { id: string; email: string; password: string; secret: string }): Promise<string> {
  const p = await passwordStep(a.email, a.password);
  if (!p.cookie || p.twoFactor !== "CODE") throw new Error(`Admin password step failed (${p.status} ${p.twoFactor})`);
  const v = await verifyStep(p.cookie, await currentCode(a));
  if (v.status !== 200) throw new Error(`Admin code step failed (${v.status} ${v.error?.code})`);
  admins.set(p.cookie, { id: a.id, secret: a.secret });
  return p.cookie;
}

/** The cookie of a new super admin. */
export const adminSession = async () => (await makeAdmin()).cookie;

/** Header with a fresh code for the admin with this cookie. */
export async function fresh(cookie: string): Promise<Record<string, string>> {
  const a = admins.get(cookie);
  if (!a) throw new Error("Not a test admin's cookie");
  return { "x-2fa-code": await currentCode(a), "x-forwarded-for": `198.51.100.${randomInt(20, 250)}` };
}

/** Also removes admins the suite created through the API. */
export const trackAdmin = (id: string) => void ids.push(id);

/** Removes the throwaway admins, what they did in the log, and the bell entries the run caused. */
export async function removeTestAdmins(): Promise<void> {
  if (!ids.length) return;
  await db.adminNote.deleteMany({ where: { adminId: { in: ids } } });
  await db.adminAction.deleteMany({ where: { adminId: { in: ids } } });
  await db.notification.deleteMany({ where: { createdAt: { gte: started }, user: { role: { in: ["ADMIN", "SUPER_ADMIN"] } } } });
  await db.rateLimit.deleteMany({ where: { OR: ids.map((id) => ({ key: { contains: id } })) } });
  await db.user.deleteMany({ where: { id: { in: ids } } });
  ids.length = 0;
}
