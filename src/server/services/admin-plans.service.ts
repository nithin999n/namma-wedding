import "server-only";
import { revalidateTag } from "next/cache";
import { db } from "@/server/db";
import { AppError } from "@/server/http";
import { ErrorCode } from "@/lib/api-types";
import { formatRupees } from "@/lib/money";
import type { PlanInput } from "@/lib/validation/admin";
import { adminLogCreate } from "@/server/services/admin-log.service";
import { PLANS_TAG, formatDuration } from "@/server/services/plan.service";
import { Prisma } from "@/generated/prisma/client";

/**
 * Plans editor. A price is always the real price (there is no "was ₹X" field, so no fake discounts). Changing a
 * plan never changes memberships already bought: each order keeps a snapshot of the plan it paid for.
 */

export interface AdminPlan extends Omit<PlanInput, "priceRupees"> {
  id: string;
  pricePaise: number;
  activeMembers: number;
  orders: number;
  lastChanged: string;
}

const featureList = (v: Prisma.JsonValue | null): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

export async function listPlansForEditor(now = new Date()): Promise<AdminPlan[]> {
  const plans = await db.plan.findMany({
    orderBy: [{ isActive: "desc" }, { sortOrder: "asc" }, { pricePaise: "asc" }],
    include: { _count: { select: { orders: true, subscriptions: { where: { status: "ACTIVE", endsAt: { gt: now } } } } } },
  });
  return plans.map(({ _count, features, createdAt, updatedAt, ...p }) => ({
    ...p,
    lastChanged: (updatedAt > createdAt ? updatedAt : createdAt).toISOString(),
    features: featureList(features),
    activeMembers: _count.subscriptions,
    orders: _count.orders,
  }));
}

function toData(input: PlanInput) {
  const { priceRupees, ...rest } = input;
  return { ...rest, pricePaise: priceRupees * 100 };
}

/** "Price ₹2,999 → ₹3,499 · Duration 3 months → 6 months" — what changed, for the action log. */
function describeChanges(before: Record<string, unknown>, after: Record<string, unknown>): string {
  const show = (k: string, v: unknown) =>
    k === "pricePaise" ? formatRupees(Number(v)) : k === "durationDays" ? formatDuration(Number(v)) : Array.isArray(v) ? `${v.length} feature(s)` : String(v ?? "—");
  const labels: Record<string, string> = {
    name: "Name", description: "Description", pricePaise: "Price", durationDays: "Duration", contactViewLimit: "Contacts",
    features: "Features", badge: "Badge", isActive: "Active", sortOrder: "Order", unlimitedForAccepted: "Unlimited for accepted",
    highlightProfile: "Highlight", letMatchesContact: "Matches can contact", privateBrowsing: "Private browsing", code: "Code",
  };
  return Object.keys(labels)
    .filter((k) => JSON.stringify(before[k] ?? null) !== JSON.stringify(after[k] ?? null))
    .map((k) => `${labels[k]} ${show(k, before[k])} → ${show(k, after[k])}`)
    .join(" · ");
}

function codeTaken(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";
}

export async function createPlan(adminId: string, input: PlanInput): Promise<{ id: string }> {
  const data = toData(input);
  try {
    const [plan] = await db.$transaction([
      db.plan.create({ data, select: { id: true } }),
      adminLogCreate({ adminId, action: "PLAN_CREATE", targetLabel: `${data.name} (${data.code})`, detail: `${formatRupees(data.pricePaise)} · ${formatDuration(data.durationDays)} · ${data.contactViewLimit} contacts` }),
    ]);
    revalidateTag(PLANS_TAG, { expire: 0 });
    return plan;
  } catch (err) {
    if (codeTaken(err)) throw new AppError(ErrorCode.CONFLICT, "A plan with this code already exists.", 409, { fields: { code: "Already used" } });
    throw err;
  }
}

export async function updatePlan(adminId: string, planId: string, input: PlanInput): Promise<{ id: string }> {
  const before = await db.plan.findUnique({ where: { id: planId } });
  if (!before) throw new AppError(ErrorCode.NOT_FOUND, "Plan not found.", 404);
  const data = toData(input);
  const changes = describeChanges({ ...before, features: featureList(before.features) }, data);
  if (!changes) return { id: planId };
  try {
    await db.$transaction([
      db.plan.update({ where: { id: planId }, data }),
      adminLogCreate({ adminId, action: "PLAN_UPDATE", targetLabel: `${data.name} (${data.code})`, detail: changes }),
    ]);
  } catch (err) {
    if (codeTaken(err)) throw new AppError(ErrorCode.CONFLICT, "A plan with this code already exists.", 409, { fields: { code: "Already used" } });
    throw err;
  }
  revalidateTag(PLANS_TAG, { expire: 0 });
  return { id: planId };
}
