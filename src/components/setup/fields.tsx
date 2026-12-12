"use client";

import { CheckIcon, MinusIcon, PlusIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export interface Option {
  value: string;
  label: string;
}

export const opts = <T extends string>(values: readonly T[], labels?: Record<T, string>): Option[] =>
  values.map((value) => ({ value, label: labels ? labels[value] : value }));

/* 16px text on phones stops iOS from zooming into the field. */
export const inputCls =
  "h-12 w-full rounded-xl border border-input bg-background px-4 text-base text-foreground shadow-xs outline-none transition-[border-color,box-shadow] placeholder:text-muted-foreground/70 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 aria-invalid:border-destructive sm:text-sm";

export const selectCls = `${inputCls} appearance-none bg-[url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 24 24%22 fill=%22none%22 stroke=%22%23790f28%22 stroke-width=%222%22><path d=%22m6 9 6 6 6-6%22/></svg>')] bg-[length:18px] bg-[right_0.9rem_center] bg-no-repeat pr-10`;

/** Label + control + error/hint, with the ids the control needs for aria-describedby. */
export function Field({
  label,
  name,
  error,
  hint,
  optional,
  className,
  children,
  as = "div",
}: {
  label: string;
  name: string;
  error?: string;
  hint?: string;
  optional?: boolean;
  className?: string;
  children: React.ReactNode;
  /** "fieldset" for chip groups, so the label is announced as the group's legend. */
  as?: "div" | "fieldset";
}) {
  const Wrapper = as;
  const LabelTag = as === "fieldset" ? "legend" : "label";
  return (
    <Wrapper className={cn("min-w-0 space-y-2", className)}>
      <LabelTag
        {...(as === "div" ? { htmlFor: name } : {})}
        id={`${name}-label`}
        className="flex items-baseline gap-2 text-[0.95rem] font-semibold text-foreground"
      >
        {label}
        {optional ? <span className="text-xs font-normal text-muted-foreground">Optional</span> : null}
      </LabelTag>
      {children}
      {error ? (
        <p id={`${name}-error`} className="text-sm font-medium text-destructive">
          {error}
        </p>
      ) : hint ? (
        <p className="text-xs text-muted-foreground">{hint}</p>
      ) : null}
    </Wrapper>
  );
}

export const describedBy = (name: string, error?: string) => ({
  id: name,
  name,
  "aria-invalid": error ? true : undefined,
  "aria-describedby": error ? `${name}-error` : undefined,
});

/** Big tappable options; one can be chosen. Tapping the chosen one again keeps it chosen. */
export function ChoiceChips({
  name,
  options,
  value,
  onChange,
  error,
  columns,
}: {
  name: string;
  options: readonly Option[];
  value: string;
  onChange: (value: string) => void;
  error?: string;
  /** Equal-width grid instead of wrapping pills (good for 2–3 short options). */
  columns?: 2 | 3;
}) {
  return (
    <div
      role="radiogroup"
      aria-labelledby={`${name}-label`}
      aria-describedby={error ? `${name}-error` : undefined}
      id={name}
      tabIndex={-1}
      className={cn(
        "outline-none",
        columns ? (columns === 2 ? "grid grid-cols-2 gap-2.5" : "grid grid-cols-3 gap-2.5") : "flex flex-wrap gap-2.5",
      )}
    >
      {options.map((o) => {
        const on = value === o.value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.value)}
            className={chipCls(on, Boolean(error), Boolean(columns))}
          >
            {on ? <CheckIcon className="size-4 shrink-0" aria-hidden="true" /> : null}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** Several can be chosen. */
export function MultiChips({
  name,
  options,
  values,
  onChange,
}: {
  name: string;
  options: readonly Option[];
  values: readonly string[];
  onChange: (values: string[]) => void;
}) {
  return (
    <div role="group" aria-labelledby={`${name}-label`} id={name} className="flex flex-wrap gap-2.5">
      {options.map((o) => {
        const on = values.includes(o.value);
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(on ? values.filter((x) => x !== o.value) : [...values, o.value])}
            className={chipCls(on, false, false)}
          >
            {on ? <CheckIcon className="size-4 shrink-0" aria-hidden="true" /> : null}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

function chipCls(on: boolean, invalid: boolean, block: boolean): string {
  return cn(
    "inline-flex min-h-12 items-center justify-center gap-1.5 rounded-full border px-4 py-2 text-[0.95rem] font-medium transition-[background-color,border-color,color,transform] outline-none select-none active:scale-[0.97] focus-visible:ring-3 focus-visible:ring-ring/40 motion-reduce:active:scale-100",
    block && "w-full rounded-xl px-3 text-center",
    on
      ? "border-primary bg-primary text-primary-foreground shadow-[0_6px_18px_-10px_rgba(121,15,40,0.8)]"
      : cn("bg-card text-foreground hover:border-gold hover:bg-gold/10", invalid ? "border-destructive/60" : "border-border"),
  );
}

/** Text box with quick picks underneath: tap one to fill the box, or type your own. */
export function TextWithPicks({
  name,
  value,
  onChange,
  picks,
  placeholder,
  error,
  list,
}: {
  name: string;
  value: string;
  onChange: (value: string) => void;
  picks?: readonly string[];
  placeholder?: string;
  error?: string;
  /** id of a <datalist> with more suggestions. */
  list?: string;
}) {
  return (
    <div className="space-y-2.5">
      <input
        {...describedBy(name, error)}
        className={inputCls}
        value={value}
        placeholder={placeholder}
        list={list}
        autoComplete="off"
        maxLength={80}
        onChange={(e) => onChange(e.target.value)}
      />
      {picks?.length ? (
        <div className="flex flex-wrap gap-2" aria-label="Quick picks">
          {picks.map((p) => {
            const on = value.trim().toLowerCase() === p.toLowerCase();
            return (
              <button
                key={p}
                type="button"
                aria-pressed={on}
                onClick={() => onChange(p)}
                className={cn(
                  "rounded-full border px-3 py-1.5 text-sm transition-colors active:scale-[0.97] motion-reduce:active:scale-100",
                  on ? "border-primary bg-primary/10 font-semibold text-primary" : "border-dashed border-border bg-background text-foreground/80 hover:border-gold",
                )}
              >
                {p}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

/** − 0 + counter for small numbers (siblings). "" means not answered. */
export function Counter({
  name,
  value,
  onChange,
  max = 10,
  label,
}: {
  name: string;
  value: string;
  onChange: (value: string) => void;
  max?: number;
  label: string;
}) {
  const n = value === "" ? 0 : Number(value);
  const btn =
    "flex size-11 items-center justify-center rounded-full border bg-card text-primary transition-colors hover:border-gold disabled:opacity-40 active:scale-95 motion-reduce:active:scale-100";
  return (
    <div className="flex items-center gap-3" id={name}>
      <button type="button" className={btn} disabled={n <= 0} onClick={() => onChange(String(Math.max(0, n - 1)))} aria-label={`Fewer ${label}`}>
        <MinusIcon className="size-4" aria-hidden="true" />
      </button>
      <output aria-live="polite" aria-label={label} className="w-8 text-center text-xl font-semibold tabular-nums">
        {n}
      </output>
      <button type="button" className={btn} disabled={n >= max} onClick={() => onChange(String(Math.min(max, n + 1)))} aria-label={`More ${label}`}>
        <PlusIcon className="size-4" aria-hidden="true" />
      </button>
    </div>
  );
}
