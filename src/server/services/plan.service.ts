import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { z } from "zod";
import { db } from "@/server/db";

/** Cache tag for the public plan list. Call `revalidateTag(PLANS_TAG)` after an admin edits plans. */
export const PLANS_TAG = "plans";

export interface PublicPlan {
  id: string;
  code: string;
  name: string;
  description: string | null;
  pricePaise: number;
  durationDays: number;
  contactViewLimit: number;
  features: string[];
  badge: string | null;
  unlimitedForAccepted: boolean;
  highlightProfile: boolean;
  letMatchesContact: boolean;
  privateBrowsing: boolean;
}

const featuresSchema = z.array(z.string().trim().min(1).max(200)).catch([]);

/** Active membership plans in display order (shared by the landing page and /plans). */
export async function getActivePlans(): Promise<PublicPlan[]> {
  "use cache";
  cacheTag(PLANS_TAG);
  cacheLife("hours");

  const rows = await db.plan.findMany({
    where: { isActive: true },
    orderBy: [{ sortOrder: "asc" }, { pricePaise: "asc" }],
    select: {
      id: true,
      code: true,
      name: true,
      description: true,
      pricePaise: true,
      durationDays: true,
      contactViewLimit: true,
      features: true,
      badge: true,
      unlimitedForAccepted: true,
      highlightProfile: true,
      letMatchesContact: true,
      privateBrowsing: true,
    },
  });
  return rows.map((r) => ({ ...r, features: featuresSchema.parse(r.features ?? []) }));
}

/** Plan length in months: 90 → 3, 180 → 6, 365 → 12. */
export function durationMonths(days: number): number {
  return days % 365 === 0 ? (days / 365) * 12 : days / 30;
}

/** Price per month in whole rupees (as paise), and whether rounding was needed. */
export function pricePerMonth(plan: Pick<PublicPlan, "pricePaise" | "durationDays">): { paise: number; exact: boolean } {
  const raw = plan.pricePaise / Math.max(1, durationMonths(plan.durationDays));
  const paise = Math.round(raw / 100) * 100;
  return { paise, exact: paise === raw };
}

/** 90 → "3 months", 365 → "12 months", 45 → "45 days". */
export function formatDuration(days: number): string {
  if (days % 365 === 0) return days === 365 ? "12 months" : `${days / 365} years`;
  if (days % 30 === 0) return `${days / 30} month${days === 30 ? "" : "s"}`;
  return `${days} days`;
}
