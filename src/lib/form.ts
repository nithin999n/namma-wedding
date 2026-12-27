import type { z } from "zod";
import { isAdminRole, type AppRole } from "@/lib/roles";

export type FieldErrors = Record<string, string>;

/** Validate form values with the same Zod schema the API uses. */
export function validate<S extends z.ZodType>(
  schema: S,
  values: unknown,
): { ok: true; data: z.infer<S> } | { ok: false; errors: FieldErrors } {
  const parsed = schema.safeParse(values);
  if (parsed.success) return { ok: true, data: parsed.data };
  const errors: FieldErrors = {};
  for (const issue of parsed.error.issues) {
    const key = issue.path.join(".") || "_";
    errors[key] ??= issue.message;
  }
  return { ok: false, errors };
}

/** Only allow same-site relative redirects (prevents open redirects via ?next=). */
export function safeNextPath(next: string | null | undefined, fallback = "/account"): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  return next;
}

/** Where a signed-in user lands: admins run the site and have no matrimony profile. */
export function homePathFor(role: AppRole): string {
  return isAdminRole(role) ? "/admin" : "/account";
}
