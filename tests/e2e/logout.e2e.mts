/**
 * Logout in a real browser, against a production build (the bug only showed there: "Logging out…" forever).
 *
 *   npm run build
 *   npx next start -p 3100
 *   BASE_URL=http://localhost:3100 npm run test:e2e:logout
 *
 * Drives the installed Google Chrome through playwright-core (no browser download). Set CHROME_PATH to use
 * another Chrome/Chromium binary. Uses throwaway e2e-*@example.test members and the seeded admin from .env.
 */
import { chromium, type Browser, type BrowserContext, type Page } from "playwright-core";
import { BASE, call, check, finish, login, makeMember, removeMembers, section, session, adminSession } from "./helpers.mjs";

const COOKIE = "nw_session";
const STUCK_MS = 15_000; // generous: the fetch timeout is 8 s, then the fallback form post

const browser: Browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH, headless: true } : { channel: "chrome", headless: true },
);
const extra: string[] = [];

/** A browser "device" signed in with `cookie` (name=value from the login API). */
async function device(cookie: string): Promise<{ ctx: BrowserContext; page: Page }> {
  const [name, ...rest] = cookie.split("=");
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 850 } }); // desktop header
  await ctx.addCookies([{ name: name!, value: rest.join("="), url: BASE, httpOnly: true, secure: BASE.startsWith("https"), sameSite: "Lax" }]);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log(`  (page error: ${e.message})`));
  return { ctx, page };
}

const hasSession = async (ctx: BrowserContext) => (await ctx.cookies(BASE)).some((c) => c.name === COOKIE && c.value !== "");
const atHome = (page: Page) => new URL(page.url()).pathname === "/";

/** Waits for the home page; false if logout got stuck on the way. */
async function landsHome(page: Page): Promise<boolean> {
  try {
    await page.waitForURL((u) => u.pathname === "/", { timeout: STUCK_MS });
    return true;
  } catch {
    return false;
  }
}

/** The bug's trigger: open a public page whose header links to /login, so the router prefetches /login while
 *  signed in (the proxy answers with a redirect to /account), then come back to the member area. */
async function warmLoginPrefetch(page: Page): Promise<void> {
  await page.getByRole("banner").getByRole("link", { name: "Plans", exact: true }).click();
  await page.waitForURL("**/plans");
  await page.waitForLoadState("networkidle");
  await page.goBack();
  await page.waitForURL((u) => u.pathname === "/account");
  await page.waitForLoadState("networkidle");
}

async function assertLoggedOut(label: string, ctx: BrowserContext, page: Page, landed: boolean): Promise<void> {
  check(`${label}: lands on the home page`, landed && atHome(page), page.url());
  check(`${label}: session cookie cleared`, !(await hasSession(ctx)));
  await page.goto(`${BASE}/account`);
  check(`${label}: /account now asks to log in`, new URL(page.url()).pathname === "/login", page.url());
}

try {
  section("API");
  {
    const json = await fetch(`${BASE}/api/v1/auth/logout`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    const set = json.headers.get("set-cookie") ?? "";
    check("JSON post: 200 and clears the cookie", json.status === 200 && new RegExp(`${COOKIE}=;`).test(set) && /Max-Age=0/i.test(set), set);
    const form = await fetch(`${BASE}/api/v1/auth/logout`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: "",
      redirect: "manual",
    });
    check("form post: 303 to the home page", form.status === 303 && form.headers.get("location") === "/", `${form.status} ${form.headers.get("location")}`);
    check("form post: clears the cookie", /Max-Age=0/i.test(form.headers.get("set-cookie") ?? ""));
    check("logout is never cached", (form.headers.get("cache-control") ?? "").includes("no-store"));
  }

  const m = await makeMember("logout", "FEMALE");
  extra.push(m.userId);

  section("Member header: Log out (after /login was prefetched while signed in)");
  {
    const { ctx, page } = await device(await session(m.email));
    await page.goto(`${BASE}/account`);
    await page.waitForLoadState("networkidle");
    await warmLoginPrefetch(page);
    await page.getByRole("banner").getByRole("button", { name: /log out/i }).click();
    await assertLoggedOut("header", ctx, page, await landsHome(page));
    await ctx.close();
  }

  section("Dashboard tile: Log out");
  {
    const { ctx, page } = await device(await session(m.email));
    await page.goto(`${BASE}/account`);
    await page.waitForLoadState("networkidle");
    await page.getByRole("main").getByRole("button", { name: /log out/i }).click();
    await assertLoggedOut("dashboard tile", ctx, page, await landsHome(page));
    await ctx.close();
  }

  section("Fallback: the API call fails");
  {
    const { ctx, page } = await device(await session(m.email));
    // Only the JSON call (fetch) fails; the fallback form post (a document navigation) goes through.
    await page.route("**/api/v1/auth/logout*", (r) => (r.request().resourceType() === "fetch" ? r.abort("failed") : r.continue()));
    await page.goto(`${BASE}/account`);
    await page.getByRole("banner").getByRole("button", { name: /log out/i }).click();
    await assertLoggedOut("failed call", ctx, page, await landsHome(page));
    await ctx.close();
  }

  section("Fallback: the API call hangs");
  {
    const { ctx, page } = await device(await session(m.email));
    await page.route("**/api/v1/auth/logout*", (r) => (r.request().resourceType() === "fetch" ? undefined : r.continue())); // never answered
    await page.goto(`${BASE}/account`);
    await page.getByRole("banner").getByRole("button", { name: /log out/i }).click();
    await assertLoggedOut("hung call", ctx, page, await landsHome(page));
    await ctx.close();
  }

  section("Settings: Log out of all devices");
  {
    const other = await session(m.email); // a second device (e.g. the phone)
    check("the other device is signed in", (await call(other, "GET", "/me/settings/email")).status === 200);
    const { ctx, page } = await device(await session(m.email));
    await page.goto(`${BASE}/account/settings`);
    await page.getByRole("button", { name: "Log out of all devices" }).click();
    await assertLoggedOut("all devices", ctx, page, await landsHome(page));
    check("the other device is signed out too", (await call(other, "GET", "/me/settings/email")).status === 401);
    check("the password still works", (await login(m.email)).status === 200);
    await ctx.close();
  }

  section("Settings: Log out of all devices when the server fails");
  {
    const { ctx, page } = await device(await session(m.email));
    await page.route("**/api/v1/auth/logout*", (r) => r.fulfill({ status: 500, contentType: "application/json", body: '{"success":false}' }));
    await page.goto(`${BASE}/account/settings`);
    await page.getByRole("button", { name: "Log out of all devices" }).click();
    const alert = page.getByRole("alert").filter({ hasText: "could not sign out your other devices" });
    await alert.waitFor({ timeout: STUCK_MS }).catch(() => undefined);
    check("says it failed instead of hanging", await alert.isVisible());
    check("the button can be used again", await page.getByRole("button", { name: "Log out of all devices" }).isEnabled());
    await ctx.close();
  }

  section("Admin header: Log out");
  {
    const { ctx, page } = await device(await adminSession());
    await page.goto(`${BASE}/admin`);
    await page.waitForLoadState("networkidle");
    check("admin panel opens", new URL(page.url()).pathname.startsWith("/admin"), page.url());
    await page.getByRole("banner").getByRole("button", { name: /log out/i }).click();
    const landed = await landsHome(page);
    check("admin: lands on the home page", landed && atHome(page), page.url());
    check("admin: session cookie cleared", !(await hasSession(ctx)));
    await page.goto(`${BASE}/admin`);
    check("admin: /admin now asks to log in", new URL(page.url()).pathname === "/login", page.url());
    await ctx.close();
  }
} finally {
  await browser.close();
  await removeMembers(extra);
}
await finish("logout");
