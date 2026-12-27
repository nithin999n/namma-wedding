import "server-only";
import { cookies } from "next/headers";
import { connection, type NextRequest, type NextResponse } from "next/server";
import { db } from "@/server/db";
import { AppError } from "@/server/http";
import { ErrorCode } from "@/lib/api-types";
import { isAdminRole, isSuperAdmin, type AppRole } from "@/lib/roles";
import { ADMIN_IDLE_MINUTES, ADMIN_PENDING_MINUTES } from "@/lib/admin-rules";
import { SESSION_COOKIE, SESSION_TTL_SECONDS, verifySession } from "@/server/auth/jwt";

export interface AuthUser {
  id: string;
  email: string;
  role: AppRole;
  /** Admins only: this login (AdminSession). */
  sessionId?: string;
}

interface Resolved {
  user: AuthUser;
  /** An admin who has given the password but not the authenticator code yet. Counts as logged out everywhere else. */
  pending: boolean;
}

/** Bearer token (mobile app) wins over the cookie (web). */
function tokenFromRequest(req: NextRequest): string | undefined {
  const header = req.headers.get("authorization");
  if (header?.toLowerCase().startsWith("bearer ")) return header.slice(7).trim();
  return req.cookies.get(SESSION_COOKIE)?.value;
}

/** Skip writing "still active" more often than this. */
const TOUCH_EVERY_MS = 30_000;

/**
 * The second step and the idle limit, for admins. Returns whether the authenticator step is still to be done, or
 * null when the session is over: ended, idle for 30 minutes, or issued before admins needed a second step.
 */
async function adminSessionState(userId: string, sid: string | undefined, touch: boolean): Promise<{ pending: boolean } | null> {
  if (!sid) return null;
  const s = await db.adminSession.findUnique({ where: { id: sid }, select: { userId: true, verifiedAt: true, lastActiveAt: true, createdAt: true, endedAt: true } });
  if (!s || s.userId !== userId || s.endedAt) return null;
  const now = Date.now();
  if (!s.verifiedAt) return now - s.createdAt.getTime() < ADMIN_PENDING_MINUTES * 60_000 ? { pending: true } : null;
  const idle = now - s.lastActiveAt.getTime();
  if (idle >= ADMIN_IDLE_MINUTES * 60_000) {
    await db.adminSession.updateMany({ where: { id: sid, endedAt: null }, data: { endedAt: new Date(now) } });
    return null;
  }
  if (touch && idle > TOUCH_EVERY_MS) await db.adminSession.updateMany({ where: { id: sid, endedAt: null }, data: { lastActiveAt: new Date(now) } });
  return { pending: false };
}

/**
 * Resolve the signed-in user from a JWT. Hits the database so that blocked
 * users and tokens revoked via tokenVersion stop working immediately.
 */
async function resolve(token: string | undefined, touch = true): Promise<Resolved | null> {
  const claims = await verifySession(token);
  if (!claims) return null;
  const row = await db.user.findUnique({
    where: { id: claims.sub },
    select: { id: true, email: true, role: true, status: true, tokenVersion: true },
  });
  if (!row || row.status !== "ACTIVE" || row.tokenVersion !== claims.tv) return null;
  const user: AuthUser = { id: row.id, email: row.email, role: row.role };
  if (!isAdminRole(row.role)) return { user, pending: false };
  const state = await adminSessionState(row.id, claims.sid, touch);
  return state ? { user: { ...user, sessionId: claims.sid }, pending: state.pending } : null;
}

/** The signed-in user. An admin who has not finished the authenticator step is not signed in yet. */
export async function getAuth(req: NextRequest): Promise<AuthUser | null> {
  const r = await resolve(tokenFromRequest(req));
  return r && !r.pending ? r.user : null;
}

export async function requireUser(req: NextRequest): Promise<AuthUser> {
  const user = await getAuth(req);
  if (!user) throw new AppError(ErrorCode.UNAUTHENTICATED, "Please log in to continue.", 401);
  return user;
}

/** ADMIN or SUPER_ADMIN, with the authenticator step done. `background`: a timed refresh, which does not keep the session alive. */
export async function requireAdmin(req: NextRequest, opts: { background?: boolean } = {}): Promise<AuthUser> {
  const r = await resolve(tokenFromRequest(req), !opts.background);
  if (!r) throw new AppError(ErrorCode.UNAUTHENTICATED, "Please log in to continue.", 401);
  if (!isAdminRole(r.user.role)) throw new AppError(ErrorCode.FORBIDDEN, "You do not have access to this.", 403);
  if (r.pending) throw new AppError(ErrorCode.TWO_FACTOR_REQUIRED, "Enter your authenticator code to continue.", 403);
  return r.user;
}

/** SUPER_ADMIN only: the admin team, plans, and downloading data. */
export async function requireSuperAdmin(req: NextRequest): Promise<AuthUser> {
  const user = await requireAdmin(req);
  if (!isSuperAdmin(user.role)) throw new AppError(ErrorCode.FORBIDDEN, "Only a super admin can do this.", 403);
  return user;
}

/** For the authenticator step itself: an admin whose password was right and whose code is still to come. */
export async function requirePendingAdmin(req: NextRequest): Promise<AuthUser & { sessionId: string }> {
  const r = await resolve(tokenFromRequest(req));
  if (!r?.user.sessionId) throw new AppError(ErrorCode.UNAUTHENTICATED, "Please log in again.", 401);
  if (!r.pending) throw new AppError(ErrorCode.CONFLICT, "You are already logged in.", 409);
  return { ...r.user, sessionId: r.user.sessionId };
}

/** Logging out: closes the admin session behind this request, if there is one. */
export async function endAdminSession(req: NextRequest): Promise<void> {
  const claims = await verifySession(tokenFromRequest(req));
  if (claims?.sid) await db.adminSession.updateMany({ where: { id: claims.sid, userId: claims.sub, endedAt: null }, data: { endedAt: new Date() } });
}

/** For Server Components / pages (web only, cookie based): also says when an admin still has to enter a code. */
export async function getPageSession(): Promise<Resolved | null> {
  const store = await cookies();
  // Checking the token's expiry reads the clock: tell Next this render is per request.
  await connection();
  return resolve(store.get(SESSION_COOKIE)?.value);
}

export async function getCurrentUser(): Promise<AuthUser | null> {
  const r = await getPageSession();
  return r && !r.pending ? r.user : null;
}

export function setSessionCookie(res: NextResponse, token: string): void {
  res.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
}

export function clearSessionCookie(res: NextResponse): void {
  res.cookies.set(SESSION_COOKIE, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

/** The mobile app sends `X-Client: mobile` and receives the JWT in the body. */
export function wantsBearerToken(req: NextRequest): boolean {
  return req.headers.get("x-client")?.toLowerCase() === "mobile";
}
