/**
 * Lost phone and no backup codes left: removes an admin's authenticator on the server. They are logged out and
 * scan a new QR code at their next login (their password still applies).
 *
 *   npm run admin:reset-2fa -- admin@example.com
 *
 * Run it only after you are sure who is asking. It is recorded in the action log.
 */
import "dotenv/config";
import { db } from "../src/server/db";

const email = process.argv[2]?.trim().toLowerCase();
if (!email) {
  console.error("Usage: npm run admin:reset-2fa -- <admin email>");
  process.exit(1);
}
let code = 0;
try {
  const u = await db.user.findUnique({ where: { email }, select: { id: true, role: true, status: true } });
  if (!u || (u.role !== "ADMIN" && u.role !== "SUPER_ADMIN") || u.status === "DELETED") {
    console.error(`No admin login with the email ${email}.`);
    code = 1;
  } else {
    const mine = { where: { userId: u.id } };
    await db.$transaction([
      db.adminTwoFactor.deleteMany(mine),
      db.adminBackupCode.deleteMany(mine),
      db.adminSession.updateMany({ where: { userId: u.id, endedAt: null }, data: { endedAt: new Date(), setupSecret: null } }),
      db.user.update({ where: { id: u.id }, data: { tokenVersion: { increment: 1 } } }),
      db.rateLimit.deleteMany({ where: { key: { contains: u.id } } }),
      db.adminAction.create({ data: { adminId: u.id, action: "TWO_FACTOR_RESET", targetLabel: email, detail: "Reset with the server command" } }),
    ]);
    console.log(`Done. ${email} is logged out and sets up a new authenticator at the next login.${u.status === "BLOCKED" ? " Note: this login is disabled." : ""}`);
  }
} catch (err) {
  console.error("Failed:", err instanceof Error ? err.message : err);
  code = 1;
}
await db.$disconnect();
process.exit(code);
