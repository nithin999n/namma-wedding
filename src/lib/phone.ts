import { z } from "zod";

/**
 * Indian mobile numbers, stored as "+91 98765 43210" (one format, so a number is unique however it was typed).
 * Accepts "9876543210", "09876543210", "+91 98765-43210", "919876543210". Mobile numbers start with 6–9.
 */
export function normalizeIndianMobile(value: string): string | null {
  let digits = value.replace(/[^\d]/g, "");
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  if (!/^[6-9]\d{9}$/.test(digits)) return null;
  return `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`;
}

/** A required Indian mobile number (registration, phone verification), normalised. */
export const mobileSchema = z
  .string("Enter your mobile number")
  .trim()
  .min(1, "Enter your mobile number")
  .max(20, "Enter a 10-digit Indian mobile number")
  .refine((v) => normalizeIndianMobile(v) !== null, "Enter a 10-digit Indian mobile number")
  .transform((v) => normalizeIndianMobile(v) as string);

/** "+91 98765 43210" → "+91 ••••• •3210", for showing a member where their code was sent. */
export function maskMobile(phone: string): string {
  return `+91 ••••• •${phone.replace(/\D/g, "").slice(-4)}`;
}
