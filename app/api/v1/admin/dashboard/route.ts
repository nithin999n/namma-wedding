import type { NextRequest } from "next/server";
import { ok, route } from "@/server/http";
import { requireAdmin } from "@/server/auth/session";
import { getDashboardStats, memberFunnel, signupsPerDay } from "@/server/services/admin.service";

/** GET /api/v1/admin/dashboard — headline numbers and sign-ups per day (30 days, IST). ADMIN only. */
export const GET = route(async (req: NextRequest) => {
  await requireAdmin(req);
  const [stats, signups, funnel] = await Promise.all([getDashboardStats(), signupsPerDay(30), memberFunnel()]);
  return ok({ stats, signups, funnel });
});
