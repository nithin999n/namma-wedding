/** Remembers which email is mid-verification without putting it in the URL. */
const KEY = "nw:pending-email";

export function setPendingEmail(email: string): void {
  try {
    sessionStorage.setItem(KEY, email);
  } catch {
    /* storage unavailable (private mode) — the page will ask for the email */
  }
}

export function getPendingEmail(): string {
  try {
    return sessionStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
}

export function clearPendingEmail(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}
