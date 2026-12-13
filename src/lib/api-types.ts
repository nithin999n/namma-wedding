/** Error codes shared by the API, the web client and (later) the mobile app. */
export const ErrorCode = {
  VALIDATION_ERROR: "VALIDATION_ERROR",
  UNAUTHENTICATED: "UNAUTHENTICATED",
  FORBIDDEN: "FORBIDDEN",
  NOT_FOUND: "NOT_FOUND",
  CONFLICT: "CONFLICT",
  EMAIL_TAKEN: "EMAIL_TAKEN",
  INVALID_CREDENTIALS: "INVALID_CREDENTIALS",
  EMAIL_NOT_VERIFIED: "EMAIL_NOT_VERIFIED",
  ACCOUNT_BLOCKED: "ACCOUNT_BLOCKED",
  INVALID_OTP: "INVALID_OTP",
  OTP_EXPIRED: "OTP_EXPIRED",
  OTP_ATTEMPTS_EXCEEDED: "OTP_ATTEMPTS_EXCEEDED",
  OTP_COOLDOWN: "OTP_COOLDOWN",
  RATE_LIMITED: "RATE_LIMITED",
  UNSUPPORTED_MEDIA_TYPE: "UNSUPPORTED_MEDIA_TYPE",
  /** A paid membership is needed for this (full profiles, contact details, sending interests). */
  PAYMENT_REQUIRED: "PAYMENT_REQUIRED",
  /** The plan's contact-view limit is used up. */
  CONTACT_LIMIT_REACHED: "CONTACT_LIMIT_REACHED",
  /** Online payments are switched off (e.g. test payments in production). */
  PAYMENTS_UNAVAILABLE: "PAYMENTS_UNAVAILABLE",
  /** The email (e.g. an OTP) could not be sent; safe to retry. */
  EMAIL_SEND_FAILED: "EMAIL_SEND_FAILED",
  INTERNAL_ERROR: "INTERNAL_ERROR",
} as const;

export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];

export interface ApiError {
  code: ErrorCode;
  message: string;
  /** Field-level validation messages, keyed by field name. */
  fields?: Record<string, string>;
  /** Seconds until the client may retry (rate limits / OTP cooldown). */
  retryAfter?: number;
}

export type ApiResponse<T> =
  | { success: true; data: T; error: null }
  | { success: false; data: null; error: ApiError };

/** What the API returns about the signed-in account. Never includes secrets. */
export interface PublicUser {
  id: string;
  email: string;
  role: "USER" | "ADMIN";
  status: "PENDING_VERIFICATION" | "ACTIVE" | "BLOCKED" | "DELETED";
  emailVerified: boolean;
  firstName: string | null;
  profileCode: string | null;
}

export interface AuthSuccess {
  user: PublicUser;
  /** Only present for clients that ask for a bearer token (mobile app). */
  token?: string;
}
