import "server-only";
import { randomInt } from "node:crypto";
import { db } from "@/server/db";
import { AppError } from "@/server/http";
import { ErrorCode, type AuthSuccess, type PublicUser } from "@/lib/api-types";
import type { LoginInput, RegisterInput, ResetPasswordInput } from "@/lib/validation/auth";
import { burnPasswordCheck, hashPassword, verifyPassword } from "@/server/auth/password";
import { signSession } from "@/server/auth/jwt";
import { issueOtp, otpCooldownRemaining, verifyOtp } from "@/server/services/otp.service";
import { enforceRateLimits, RateRules } from "@/server/services/rate-limit.service";
import { Prisma } from "@/generated/prisma/client";
import { business } from "@/lib/site";
import { isAdminRole } from "@/lib/roles";
import type { RequestInfo } from "@/server/request-info";
import { startAdminSession } from "@/server/services/two-factor.service";
import { notifyTeam } from "@/server/services/admin-notification.service";
import { sendNotification } from "@/server/providers/email";
import { smsEnabled } from "@/server/providers/sms";
import { passwordChangedEmail, welcomeEmail } from "@/server/emails/notification-emails";

const publicUserSelect = {
  id: true,
  email: true,
  role: true,
  status: true,
  emailVerifiedAt: true,
  phone: true,
  phoneVerifiedAt: true,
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
    hasPhone: u.phone !== null,
    phoneVerified: u.phoneVerifiedAt !== null,
    // When SMS verification is on, the mobile number is verified after the email (see /account/verify-phone).
    needsPhoneVerification: smsEnabled() && u.role === "USER" && u.phoneVerifiedAt === null,
    firstName: u.profile?.firstName ?? null,
    profileCode: u.profile?.profileCode ?? null,
  };
}

type SignedIn = AuthSuccess & { token: string };

/**
 * A session for an account whose password (or email code) was just proven. Members are logged in; admins only get
 * a session for the authenticator step, and count as logged in after it (completeAdminLogin).
 */
async function sessionFor(u: UserRow, info: RequestInfo): Promise<SignedIn> {
  const claims = { sub: u.id, role: u.role, tv: u.tokenVersion };
  if (isAdminRole(u.role)) {
    const { sessionId, twoFactor } = await startAdminSession(u.id, info);
    return { user: toPublicUser(u), token: await signSession({ ...claims, sid: sessionId }), twoFactor };
  }
  await db.$transaction([
    db.user.update({ where: { id: u.id }, data: { lastLoginAt: new Date() } }),
    db.loginEvent.create({ data: { userId: u.id, ip: info.ip, device: info.device } }),
  ]);
  return { user: toPublicUser(u), token: await signSession(claims) };
}

/** The bell in /admin: someone has joined (their email is proven). */
async function tellTeamAboutNewMember(userId: string): Promise<void> {
  const p = await db.profile.findUnique({ where: { userId }, select: { firstName: true, lastName: true, profileCode: true } });
  await notifyTeam({
    type: "ADMIN_NEW_MEMBER",
    title: p ? `New member: ${p.firstName} ${p.lastName} (${p.profileCode})` : "New member",
    link: `/admin/users/${userId}`,
    dedupeKey: `new-member:${userId}`,
  });
}

function newProfileCode(): string {
  return `NW${randomInt(100_000, 1_000_000)}`;
}

function isUniqueViolation(err: unknown, field: string): boolean {
  if (!(err instanceof Prisma.PrismaClientKnownRequestError) || err.code !== "P2002") return false;
  return JSON.stringify(err.meta ?? {}).includes(field);
}

const phoneTaken = () =>
  new AppError(ErrorCode.PHONE_TAKEN, "An account with this mobile number already exists. Please log in.", 409, {
    fields: { phone: "This mobile number is already registered" },
  });

const invalidCredentials = () =>
  new AppError(ErrorCode.INVALID_CREDENTIALS, "Incorrect email or password.", 401);

// ─── Register ────────────────────────────────────────────────

export interface RegisterResult {
  email: string;
  /** Shown to the member on the verify page. */
  message: string;
}

/**
 * Creates the account (PENDING_VERIFICATION) plus a DRAFT profile, then emails an OTP.
 *
 * Registering again with an email that was never verified is treated as "send me my code again",
 * not as a new attempt: it does not count against the sign-up limit, updates the details (nobody
 * has proven ownership of the address yet) and never blocks. If a code was sent moments ago, or the
 * address has had several codes recently, the member is sent to the verify page to use the last one.
 */
export async function register(input: RegisterInput, ip: string): Promise<RegisterResult> {
  const existing = await db.user.findUnique({ where: { email: input.email }, select: { id: true, status: true } });

  if (existing?.status !== "PENDING_VERIFICATION") {
    await enforceRateLimits([[RateRules.registerIp, ip]]);
  }
  if (existing && existing.status !== "PENDING_VERIFICATION") {
    throw new AppError(ErrorCode.EMAIL_TAKEN, "An account with this email already exists. Please log in.", 409, {
      fields: { email: "This email is already registered" },
    });
  }

  // One account per number (a member re-registering their own unverified email may keep or change theirs).
  const phoneOwner = await db.user.findUnique({ where: { phone: input.phone }, select: { id: true } });
  if (phoneOwner && phoneOwner.id !== existing?.id) throw phoneTaken();

  const passwordHash = await hashPassword(input.password);
  const profileData = {
    firstName: input.firstName,
    lastName: input.lastName,
    gender: input.gender,
    dateOfBirth: new Date(`${input.dateOfBirth}T00:00:00Z`),
    profileCreatedFor: input.profileCreatedFor,
  };

  if (!existing) {
    await enforceRateLimits([
      [RateRules.otpSendEmail, input.email],
      [RateRules.otpSendIp, ip],
    ]);
    const userId = await createUserWithProfile(input.email, input.phone, passwordHash, profileData);
    await issueOtp({ userId, email: input.email, name: input.firstName, purpose: "EMAIL_VERIFICATION" });
    return { email: input.email, message: "We have sent a 6-digit code to your email." };
  }

  try {
    await db.user.update({ where: { id: existing.id }, data: { passwordHash, phone: input.phone, profile: { update: profileData } } });
  } catch (err) {
    if (isUniqueViolation(err, "phone")) throw phoneTaken();
    throw err;
  }

  const lastCodeAgo = "We sent a code to this email a moment ago. Enter it below, or tap “Resend code” in a minute.";
  if ((await otpCooldownRemaining(existing.id, "EMAIL_VERIFICATION")) > 0) {
    return { email: input.email, message: lastCodeAgo };
  }
  try {
    await enforceRateLimits([
      [RateRules.otpSendEmail, input.email],
      [RateRules.otpSendIp, ip],
    ]);
  } catch (err) {
    if (!(err instanceof AppError) || err.code !== ErrorCode.RATE_LIMITED) throw err;
    const minutes = Math.max(1, Math.ceil((err.extra.retryAfter ?? 60) / 60));
    return {
      email: input.email,
      message: `This email is already registered and waiting for verification. Use the last code we sent; you can ask for a new one in ${minutes} minute${minutes === 1 ? "" : "s"}.`,
    };
  }
  await issueOtp({ userId: existing.id, email: input.email, name: input.firstName, purpose: "EMAIL_VERIFICATION" });
  return {
    email: input.email,
    message: "This email is already registered and waiting for verification. We have sent you a new code.",
  };
}

async function createUserWithProfile(
  email: string,
  phone: string,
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
        data: { email, phone, passwordHash, profile: { create: { ...profile, profileCode: newProfileCode() } } },
        select: { id: true },
      });
      return user.id;
    } catch (err) {
      if (isUniqueViolation(err, "profileCode")) continue;
      if (isUniqueViolation(err, "phone")) throw phoneTaken();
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

export async function verifyEmail(email: string, code: string, info: RequestInfo): Promise<SignedIn> {
  const user = await db.user.findUnique({ where: { email }, select: { id: true, status: true } });
  if (!user || user.status !== "PENDING_VERIFICATION") {
    // Same answer for "no such account" and "already verified" — no account probing.
    throw new AppError(ErrorCode.INVALID_OTP, "This code is not valid. Please request a new one.", 400);
  }

  await verifyOtp({ userId: user.id, purpose: "EMAIL_VERIFICATION", code });

  const updated = await db.user.update({
    where: { id: user.id },
    data: { status: "ACTIVE", emailVerifiedAt: new Date() },
    select: publicUserSelect,
  });
  sendNotification(welcomeEmail({ to: updated.email, name: updated.profile?.firstName ?? "there" }));
  await tellTeamAboutNewMember(updated.id);
  return sessionFor(updated, info);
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

export async function login(input: LoginInput, info: RequestInfo): Promise<SignedIn> {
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

  return sessionFor(user, info);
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
  if (user.status === "PENDING_VERIFICATION") await tellTeamAboutNewMember(user.id);
}

// ─── Me ─────────────────────────────────────────────────────

export async function getPublicUser(userId: string): Promise<PublicUser | null> {
  const user = await db.user.findUnique({ where: { id: userId }, select: publicUserSelect });
  return user ? toPublicUser(user) : null;
}
