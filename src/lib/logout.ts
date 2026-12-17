/**
 * Browser-side logout. It always ends in a full page load, never a client-side router navigation: the router may
 * hold a prefetched `/login → /account` redirect from while the member was signed in. Replaying it after the cookie
 * is gone bounced between the member pages and `/login` and left the header on "Logging out…" for good.
 */

const ENDPOINT = "/api/v1/auth/logout";
/** A logout that has not answered by then is treated as failed (fallback below). */
const TIMEOUT_MS = 8000;

/** Full page load of the home page, which also clears everything the signed-in session left in memory. */
function goHome(): void {
  window.location.replace(`${window.location.origin}/`);
}

/**
 * Fallback: a native form POST to the same endpoint. The server clears the cookie and answers 303 → `/`.
 * It needs no fetch, JSON or router, so it still works when the API call failed or hung.
 */
function formLogout(): void {
  const form = document.createElement("form");
  form.method = "POST";
  form.action = ENDPOINT;
  form.hidden = true;
  document.body.append(form);
  form.submit();
}

async function post(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
      credentials: "same-origin",
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return res.ok;
  } catch {
    return false; // network error or timeout
  }
}

/** Signs out on this device. Always clears the session cookie and lands on the home page. */
export async function logoutThisDevice(): Promise<void> {
  if (await post(ENDPOINT)) goHome();
  else formLogout();
}

/**
 * Signs out everywhere (every token is revoked, mobile included), then goes home like `logoutThisDevice`.
 * If the server could not revoke the other sessions it says so and keeps this device signed in, so the
 * member can try again instead of wrongly believing the other devices were signed out.
 */
export async function logoutAllDevices(): Promise<{ ok: true } | { ok: false; message: string }> {
  if (await post(`${ENDPOINT}?all=1`)) {
    goHome();
    return { ok: true };
  }
  return { ok: false, message: "We could not sign out your other devices. Please check your connection and try again." };
}
