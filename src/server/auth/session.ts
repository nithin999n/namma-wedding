import "server-only";
import { cookies } from "next/headers";
import { connection, type NextRequest, type NextResponse } from "next/server";
import { db } from "@/server/db";
import { AppError } from "@/server/http";
import { ErrorCode } from "@/lib/api-types";
import { isAdminRole, isSuperAdmin, type AppRole } from "@/lib/roles";
import { SESSION_COOKIE, SESSION_TTL_SECONDS, verifySession } from "@/server/auth/jwt";

export interface AuthUser {
  id: string;
  email: string;
  role: AppRole;
}

/** Bearer token (mobile app) wins over the cookie (web). */
function tokenFromRequest(req: NextRequest): string | undefined {
  const header = req.headers.get("authorization");
  if (header?.toLowerCase().startsWith("bearer ")) return header.slice(7).trim();
  return req.cookies.get(SESSION_COOKIE)?.value;
}

/**
 * Resolve the signed-in user from a JWT. Hits the database so that blocked
 * users and tokens revoked via tokenVersion stop working immediately.
 */
async function resolve(token: string | undefined): Promise<AuthUser | null> {
  const claims = await verifySession(token);
  if (!claims) return null;
  const user = await db.user.findUnique({
    where: { id: claims.sub },
    select: { id: true, email: true, role: true, status: true, tokenVersion: true },
  });
  if (!user || user.status !== "ACTIVE" || user.tokenVersion !== claims.tv) return null;
  return { id: user.id, email: user.email, role: user.role };
}

export function getAuth(req: NextRequest): Promise<AuthUser | null> {
  return resolve(tokenFromRequest(req));
}

export async function requireUser(req: NextRequest): Promise<AuthUser> {
  const user = await getAuth(req);
  if (!user) throw new AppError(ErrorCode.UNAUTHENTICATED, "Please log in to continue.", 401);
  return user;
}

/** ADMIN or SUPER_ADMIN. */
export async function requireAdmin(req: NextRequest): Promise<AuthUser> {
  const user = await requireUser(req);
  if (!isAdminRole(user.role)) throw new AppError(ErrorCode.FORBIDDEN, "You do not have access to this.", 403);
  return user;
}

/** SUPER_ADMIN only: the admin team, and downloading member data. */
export async function requireSuperAdmin(req: NextRequest): Promise<AuthUser> {
  const user = await requireUser(req);
  if (!isSuperAdmin(user.role)) throw new AppError(ErrorCode.FORBIDDEN, "Only a super admin can do this.", 403);
  return user;
}

/** For Server Components / pages (web only, cookie based). */
export async function getCurrentUser(): Promise<AuthUser | null> {
  const store = await cookies();
  // Checking the token's expiry reads the clock: tell Next this render is per request.
  await connection();
  return resolve(store.get(SESSION_COOKIE)?.value);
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
