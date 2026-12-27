"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useStepUp } from "@/components/admin/step-up";
import { apiRequest } from "@/lib/api-client";
import { cn } from "@/lib/utils";

export interface PlanFormValues {
  id?: string;
  code: string;
  name: string;
  description: string;
  priceRupees: string;
  durationDays: string;
  contactViewLimit: string;
  features: string;
  badge: string;
  isActive: boolean;
  sortOrder: string;
  unlimitedForAccepted: boolean;
  highlightProfile: boolean;
  letMatchesContact: boolean;
  privateBrowsing: boolean;
}

export const EMPTY_PLAN: PlanFormValues = {
  code: "", name: "", description: "", priceRupees: "", durationDays: "90", contactViewLimit: "30", features: "", badge: "",
  isActive: true, sortOrder: "0", unlimitedForAccepted: false, highlightProfile: false, letMatchesContact: false, privateBrowsing: false,
};

const input = "h-11 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40";

/** Create or edit one plan. The price is the real price: there is no "was ₹X" field, so no fake discounts. */
export function PlanEditor({ initial, onDone }: { initial: PlanFormValues; onDone?: () => void }) {
  const router = useRouter();
  const stepUp = useStepUp();
  const [v, setV] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const set = <K extends keyof PlanFormValues>(k: K, val: PlanFormValues[K]) => {
    setV((x) => ({ ...x, [k]: val }));
    setErrors((e) => ({ ...e, [k]: "" }));
  };
  const id = (k: string) => `${initial.id ?? "new"}-${k}`;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const body = {
      code: v.code,
      name: v.name,
      description: v.description,
      priceRupees: v.priceRupees,
      durationDays: v.durationDays,
      contactViewLimit: v.contactViewLimit,
      features: v.features.split("\n").map((f) => f.trim()).filter(Boolean),
      badge: v.badge,
      isActive: v.isActive,
      sortOrder: v.sortOrder || "0",
      unlimitedForAccepted: v.unlimitedForAccepted,
      highlightProfile: v.highlightProfile,
      letMatchesContact: v.letMatchesContact,
      privateBrowsing: v.privateBrowsing,
    };
    const res = await stepUp({ title: v.id ? `Save ${v.name || "plan"}` : "Create this plan", text: "Prices and limits change for everyone who buys from now on.", confirmLabel: v.id ? "Save plan" : "Create plan" }, (code) =>
      apiRequest<{ id: string }>(v.id ? `/admin/plans/${v.id}` : "/admin/plans", { method: v.id ? "PATCH" : "POST", body, code }),
    );
    setSaving(false);
    if (!res) return;
    if (!res.success) {
      setErrors(res.error.fields ?? {});
      toast.error(res.error.message);
      return;
    }
    toast.success(v.id ? `${v.name} saved. The plans page shows it now.` : `${v.name} created.`);
    onDone?.();
    router.refresh();
  }

  const text = (k: keyof PlanFormValues, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div className="space-y-1.5">
      <label htmlFor={id(k)} className="text-sm font-medium">{label}</label>
      <input
        id={id(k)}
        className={cn(input, errors[k] && "border-destructive")}
        value={String(v[k])}
        aria-invalid={Boolean(errors[k]) || undefined}
        onChange={(e) => set(k, e.target.value as never)}
        {...props}
      />
      {errors[k] ? <p className="text-xs font-medium text-destructive">{errors[k]}</p> : null}
    </div>
  );
  const check = (k: keyof PlanFormValues, label: string) => (
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" className="size-4 accent-[var(--primary)]" checked={Boolean(v[k])} onChange={(e) => set(k, e.target.checked as never)} />
      {label}
    </label>
  );

  return (
    <form onSubmit={save} noValidate className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {text("name", "Name", { maxLength: 60 })}
        {text("code", "Code", { maxLength: 40, placeholder: "GOLD_PLUS" })}
        {text("priceRupees", "Price (₹)", { inputMode: "numeric" })}
        {text("durationDays", "Duration (days)", { inputMode: "numeric" })}
        {text("contactViewLimit", "Contact views", { inputMode: "numeric" })}
        {text("badge", "Badge (optional)", { maxLength: 30, placeholder: "Most popular" })}
        {text("sortOrder", "Order on page", { inputMode: "numeric" })}
      </div>
      {text("description", "Short description (optional)", { maxLength: 500 })}
      <div className="space-y-1.5">
        <label htmlFor={id("features")} className="text-sm font-medium">Extra features (one per line, optional)</label>
        <textarea
          id={id("features")}
          rows={3}
          className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40"
          value={v.features}
          onChange={(e) => set("features", e.target.value)}
        />
        {errors.features ? <p className="text-xs font-medium text-destructive">{errors.features}</p> : null}
      </div>
      <fieldset className="flex flex-wrap gap-x-6 gap-y-2">
        <legend className="mb-1 text-sm font-medium">Included</legend>
        {check("unlimitedForAccepted", "Unlimited contacts for accepted interests")}
        {check("highlightProfile", "Highlighted profile")}
        {check("letMatchesContact", "Matches can contact directly")}
        {check("privateBrowsing", "Private browsing")}
      </fieldset>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
        {check("isActive", "Active (shown on the plans page and can be bought)")}
        <Button type="submit" disabled={saving} className="h-11 rounded-full px-6">
          {saving ? "Saving…" : v.id ? "Save plan" : "Create plan"}
        </Button>
      </div>
    </form>
  );
}

/** "Add a plan" toggle around an empty editor. */
export function NewPlan() {
  const [open, setOpen] = useState(false);
  return open ? (
    <div className="rounded-2xl border-2 border-gold/50 bg-card p-5 sm:p-6">
      <h2 className="mb-4 text-2xl font-semibold">New plan</h2>
      <PlanEditor initial={EMPTY_PLAN} onDone={() => setOpen(false)} />
    </div>
  ) : (
    <Button type="button" className="h-11 rounded-full px-6" onClick={() => setOpen(true)}>
      Add a plan
    </Button>
  );
}
