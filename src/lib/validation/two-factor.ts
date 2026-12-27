import { z } from "zod";

/** A 6-digit authenticator code. */
export const totpCodeSchema = z.object({ code: z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit code") });

/** An authenticator code, or a backup code like K7QMP-2XWRA. */
export const loginCodeSchema = z.object({ code: z.string().trim().min(6, "Enter your code").max(20, "That code is too long") });
