import type { NextRequest } from "next/server";
import { ok, route } from "@/server/http";
import { requireAdmin } from "@/server/auth/session";
import { getDashboardStats, signupsPerDay } from "@/server/services/admin.service";

/** GET /api/v1/admin/dashboard — headline numbers and sign-ups per day (30 days, IST). ADMIN only. */
export const GET = route(async (req: NextRequest) => {
  await requireAdmin(req);
  const [stats, signups] = await Promise.all([getDashboardStats(), signupsPerDay(30)]);
  return ok({ stats, signups });
});
