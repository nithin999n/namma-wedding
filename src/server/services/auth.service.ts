import "server-only";
import { randomInt } from "node:crypto";
import { db } from "@/server/db";
import { AppError } from "@/server/http";
import { ErrorCode, type PublicUser } from "@/lib/api-types";
import type { LoginInput, RegisterInput, ResetPasswordInput } from "@/lib/validation/auth";
import { burnPasswordCheck, hashPassword, verifyPassword } from "@/server/auth/password";
import { signSession } from "@/server/auth/jwt";
import { issueOtp, verifyOtp } from "@/server/services/otp.service";
import { Prisma } from "@/generated/prisma/client";
import { business } from "@/lib/site";
import { sendNotification } from "@/server/providers/email";
import { passwordChangedEmail, welcomeEmail } from "@/server/emails/notification-emails";

const publicUserSelect = {
  id: true,
  email: true,
  role: true,
  status: true,
  emailVerifiedAt: true,
  tokenVersion: true,
  profile: { select: { firstName: true, profileCode: true } },
} as const;

type UserRow = Prisma.UserGetPayload<{ select: typeof publicUserSelect }>;

function toPublicUser(u: UserRow): PublicUser {
  return {
    id: u.id,
    email: u.email,
    role: u.role,
    status: u.status,
    emailVerified: u.emailVerifiedAt !== null,
    firstName: u.profile?.firstName ?? null,
    profileCode: u.profile?.profileCode ?? null,
  };
}

async function sessionFor(u: UserRow): Promise<{ user: PublicUser; token: string }> {
  const token = await signSession({ sub: u.id, role: u.role, tv: u.tokenVersion });
  return { user: toPublicUser(u), token };
}

function newProfileCode(): string {
  return `NW${randomInt(100_000, 1_000_000)}`;
}

function isUniqueViolation(err: unknown, field: string): boolean {
  if (!(err instanceof Prisma.PrismaClientKnownRequestError) || err.code !== "P2002") return false;
  return JSON.stringify(err.meta ?? {}).includes(field);
}

const invalidCredentials = () =>
  new AppError(ErrorCode.INVALID_CREDENTIALS, "Incorrect email or password.", 401);

// ─── Register ────────────────────────────────────────────────

/**
 * Creates the account (PENDING_VERIFICATION) plus a DRAFT profile, then emails an OTP.
 * Re-registering an email that was never verified replaces the earlier details,
 * since nobody has proven ownership of that address yet.
 */
export async function register(input: RegisterInput): Promise<{ email: string }> {
  const passwordHash = await hashPassword(input.password);
  const profileData = {
    firstName: input.firstName,
    lastName: input.lastName,
    gender: input.gender,
    dateOfBirth: new Date(`${input.dateOfBirth}T00:00:00Z`),
    profileCreatedFor: input.profileCreatedFor,
  };

  const existing = await db.user.findUnique({ where: { email: input.email }, select: { id: true, status: true } });
  if (existing && existing.status !== "PENDING_VERIFICATION") {
    throw new AppError(ErrorCode.EMAIL_TAKEN, "An account with this email already exists. Please log in.", 409, {
      fields: { email: "This email is already registered" },
    });
  }

  let userId: string;
  if (existing) {
    await db.user.update({
      where: { id: existing.id },
      data: { passwordHash, profile: { update: profileData } },
    });
    userId = existing.id;
  } else {
    userId = await createUserWithProfile(input.email, passwordHash, profileData);
  }

  await issueOtp({ userId, email: input.email, name: input.firstName, purpose: "EMAIL_VERIFICATION" }).catch(
    (err: unknown) => {
      // A cooldown on re-registration is fine: the earlier code is still valid.
      if (err instanceof AppError && err.code === ErrorCode.OTP_COOLDOWN) return;
      throw err;
    },
  );

  return { email: input.email };
}

async function createUserWithProfile(
  email: string,
  passwordHash: string,
  profile: {
    firstName: string;
    lastName: string;
    gender: RegisterInput["gender"];
    dateOfBirth: Date;
    profileCreatedFor: RegisterInput["profileCreatedFor"];
  },
): Promise<string> {
  // Profile codes are random (not sequential) so members cannot be enumerated.
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      const user = await db.user.create({
        data: { email, passwordHash, profile: { create: { ...profile, profileCode: newProfileCode() } } },
        select: { id: true },
      });
      return user.id;
    } catch (err) {
      if (isUniqueViolation(err, "profileCode")) continue;
      if (isUniqueViolation(err, "email")) {
        throw new AppError(ErrorCode.EMAIL_TAKEN, "An account with this email already exists. Please log in.", 409, {
          fields: { email: "This email is already registered" },
        });
      }
      throw err;
    }
  }
  throw new Error("Could not allocate a unique profile code");
}

// ─── Email verification ─────────────────────────────────────

export async function verifyEmail(email: string, code: string): Promise<{ user: PublicUser; token: string }> {
  const user = await db.user.findUnique({ where: { email }, select: { id: true, status: true } });
  if (!user || user.status !== "PENDING_VERIFICATION") {
    // Same answer for "no such account" and "already verified" — no account probing.
    throw new AppError(ErrorCode.INVALID_OTP, "This code is not valid. Please request a new one.", 400);
  }

  await verifyOtp({ userId: user.id, purpose: "EMAIL_VERIFICATION", code });

  const updated = await db.user.update({
    where: { id: user.id },
    data: { status: "ACTIVE", emailVerifiedAt: new Date(), lastLoginAt: new Date() },
    select: publicUserSelect,
  });
  sendNotification(welcomeEmail({ to: updated.email, name: updated.profile?.firstName ?? "there" }));
  return sessionFor(updated);
}

/** Always resolves silently unless the caller hit the resend cooldown. */
export async function resendVerification(email: string): Promise<void> {
  const user = await db.user.findUnique({
    where: { email },
    select: { id: true, status: true, profile: { select: { firstName: true } } },
  });
  if (!user || user.status !== "PENDING_VERIFICATION") return;
  await issueOtp({
    userId: user.id,
    email,
    name: user.profile?.firstName ?? "there",
    purpose: "EMAIL_VERIFICATION",
  });
}

// ─── Login / logout ─────────────────────────────────────────

export async function login(input: LoginInput): Promise<{ user: PublicUser; token: string }> {
  const user = await db.user.findUnique({
    where: { email: input.email },
    select: { ...publicUserSelect, passwordHash: true },
  });

  if (!user || user.status === "DELETED") {
    await burnPasswordCheck(input.password);
    throw invalidCredentials();
  }
  if (!(await verifyPassword(input.password, user.passwordHash))) throw invalidCredentials();

  // Status is only revealed once the password has been proven.
  if (user.status === "BLOCKED") {
    throw new AppError(
      ErrorCode.ACCOUNT_BLOCKED,
      `This account has been suspended. Please contact ${business.supportEmail}.`,
      403,
    );
  }
  if (user.status === "PENDING_VERIFICATION") {
    throw new AppError(ErrorCode.EMAIL_NOT_VERIFIED, "Please verify your email to continue.", 403);
  }

  const updated = await db.user.update({
    where: { id: user.id },
    data: { lastLoginAt: new Date() },
    select: publicUserSelect,
  });
  return sessionFor(updated);
}

/** Invalidates every token issued to this user (all devices). */
export async function revokeAllSessions(userId: string): Promise<void> {
  await db.user.update({ where: { id: userId }, data: { tokenVersion: { increment: 1 } } });
}

// ─── Forgot / reset password ────────────────────────────────

/**
 * Sends a reset code if the account exists. The response is identical either
 * way (including during the resend cooldown) so emails cannot be probed.
 */
export async function forgotPassword(email: string): Promise<void> {
  const user = await db.user.findUnique({
    where: { email },
    select: { id: true, status: true, profile: { select: { firstName: true } } },
  });
  if (!user || (user.status !== "ACTIVE" && user.status !== "PENDING_VERIFICATION")) return;

  try {
    await issueOtp({ userId: user.id, email, name: user.profile?.firstName ?? "there", purpose: "PASSWORD_RESET" });
  } catch (err) {
    if (err instanceof AppError && err.code === ErrorCode.OTP_COOLDOWN) return;
    throw err;
  }
}

export async function resetPassword(input: ResetPasswordInput): Promise<void> {
  const user = await db.user.findUnique({ where: { email: input.email }, select: { id: true, status: true } });
  if (!user || (user.status !== "ACTIVE" && user.status !== "PENDING_VERIFICATION")) {
    throw new AppError(ErrorCode.INVALID_OTP, "This code is not valid. Please request a new one.", 400);
  }

  await verifyOtp({ userId: user.id, purpose: "PASSWORD_RESET", code: input.code });

  const changed = await db.user.update({
    where: { id: user.id },
    select: { email: true, profile: { select: { firstName: true } } },
    data: {
      passwordHash: await hashPassword(input.password),
      tokenVersion: { increment: 1 }, // sign out everywhere
      // Receiving the code proves the email belongs to them.
      ...(user.status === "PENDING_VERIFICATION" ? { status: "ACTIVE", emailVerifiedAt: new Date() } : {}),
    },
  });
  sendNotification(passwordChangedEmail({ to: changed.email, name: changed.profile?.firstName ?? "there" }));
}

// ─── Me ─────────────────────────────────────────────────────

export async function getPublicUser(userId: string): Promise<PublicUser | null> {
  const user = await db.user.findUnique({ where: { id: userId }, select: publicUserSelect });
  return user ? toPublicUser(user) : null;
}
