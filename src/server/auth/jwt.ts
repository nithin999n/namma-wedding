import { SignJWT, jwtVerify } from "jose";
import { isAppRole, type AppRole } from "@/lib/roles";

/**
 * Kept free of `server-only` and Prisma so it can also run in proxy.ts.
 * Reads JWT_SECRET straight from process.env for the same reason.
 */

export const SESSION_COOKIE = "nw_session";
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 days

const ISSUER = "nammawedding";
const AUDIENCE = "nammawedding:api";

export interface SessionClaims {
  sub: string; // user id
  role: AppRole;
  tv: number; // user.tokenVersion at issue time
  /** Admins only: the AdminSession row that says whether the second step is done and the session still in use. */
  sid?: string;
}

function secretKey(): Uint8Array {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("JWT_SECRET is missing or shorter than 32 characters");
  }
  return new TextEncoder().encode(secret);
}

export async function signSession(claims: SessionClaims): Promise<string> {
  return new SignJWT({ role: claims.role, tv: claims.tv, ...(claims.sid ? { sid: claims.sid } : {}) })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(claims.sub)
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_TTL_SECONDS}s`)
    .sign(secretKey());
}

/** Returns the claims, or null for a missing / invalid / expired token. */
export async function verifySession(token: string | undefined | null): Promise<SessionClaims | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secretKey(), {
      issuer: ISSUER,
      audience: AUDIENCE,
      algorithms: ["HS256"],
    });
    const role = payload.role;
    const tv = payload.tv;
    if (typeof payload.sub !== "string" || !isAppRole(role) || typeof tv !== "number") {
      return null;
    }
    return { sub: payload.sub, role, tv, ...(typeof payload.sid === "string" ? { sid: payload.sid } : {}) };
  } catch {
    return null;
  }
}
