/** Runs once when the Next.js server starts: starts the membership job scheduler (Node.js runtime only). */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  if (process.env.JOBS_ENABLED?.trim().toLowerCase() === "false") return;
  const { startScheduler } = await import("./src/server/jobs/scheduler");
  startScheduler();
}
