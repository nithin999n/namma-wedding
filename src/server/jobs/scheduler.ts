import { runMatchSummary } from "@/server/services/admin-matches.service";
import { runHousekeeping } from "@/server/services/housekeeping.service";
import { runMembershipJobs } from "@/server/services/membership-jobs.service";

/**
 * Runs the membership job (expiry, reminders) inside the app process: first a minute after start, then every
 * 15 minutes. Production runs ONE PM2 process, so there is one scheduler; the job is safe to run twice anyway.
 * Turn it off with JOBS_ENABLED="false" (e.g. on a second process). Admins can also run it from /admin.
 */
const EVERY_MS = 15 * 60 * 1000;
const FIRST_RUN_MS = 60 * 1000;

const state = globalThis as typeof globalThis & { __nwJobsStarted?: boolean };

async function tick(): Promise<void> {
  try {
    const r = await runMembershipJobs();
    if (r.reminded || r.expired) console.info(`[jobs] memberships: ${r.reminded} reminded, ${r.expired} expired`);
  } catch (err) {
    console.error("[jobs] membership job failed:", err instanceof Error ? err.message : err);
  }
  await runMatchSummary().catch((err: unknown) => console.error("[jobs] match summary failed:", err instanceof Error ? err.message : err));
  await runHousekeeping().catch((err: unknown) => console.error("[jobs] housekeeping failed:", err instanceof Error ? err.message : err));
}

export function startScheduler(): void {
  if (state.__nwJobsStarted) return;
  state.__nwJobsStarted = true;
  // unref: the timers never keep a process alive on their own (build workers, scripts).
  setTimeout(() => void tick(), FIRST_RUN_MS).unref();
  setInterval(() => void tick(), EVERY_MS).unref();
  console.info("[jobs] membership scheduler started (every 15 minutes)");
}
