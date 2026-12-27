import "server-only";
import { db } from "@/server/db";

const DAY_MS = 86_400_000;
const LOGIN_DAYS = 180;
const ADMIN_DAYS = 90;
const EVERY_MS = 12 * 60 * 60 * 1000;

const state = globalThis as typeof globalThis & { __nwHousekeepingAt?: number };

/**
 * Deletes old technical records, about twice a day: login history after 180 days, finished admin sessions and read
 * admin notifications after 90. The action log is never touched.
 */
export async function runHousekeeping(now = new Date()): Promise<void> {
  if (state.__nwHousekeepingAt && now.getTime() - state.__nwHousekeepingAt < EVERY_MS) return;
  state.__nwHousekeepingAt = now.getTime();
  const ago = (days: number) => new Date(now.getTime() - days * DAY_MS);
  await db.loginEvent.deleteMany({ where: { createdAt: { lt: ago(LOGIN_DAYS) } } });
  await db.adminSession.deleteMany({ where: { createdAt: { lt: ago(ADMIN_DAYS) }, lastActiveAt: { lt: ago(1) } } });
  await db.notification.deleteMany({ where: { createdAt: { lt: ago(ADMIN_DAYS) }, readAt: { not: null }, user: { role: { in: ["ADMIN", "SUPER_ADMIN"] } } } });
}
