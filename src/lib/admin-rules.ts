/** Admin sign-in rules shared by the server and the admin pages. */

/** An admin session ends after this long without activity (background refreshes do not count as activity). */
export const ADMIN_IDLE_MINUTES = 30;
/** After the password, this long to finish the authenticator step. */
export const ADMIN_PENDING_MINUTES = 15;
/** Carries the fresh authenticator code for sensitive actions. */
export const FRESH_CODE_HEADER = "x-2fa-code";
/** How often the bell asks for new notifications. */
export const ADMIN_POLL_MS = 8_000;
