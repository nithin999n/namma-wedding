"use client";

import { motion, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";

/** Circular progress (0–100) that fills in when it first appears. */
export function CompletenessRing({
  percent,
  size = 132,
  tone = "light",
  compact = false,
  hideLabel = false,
  className,
}: {
  percent: number;
  size?: number;
  /** Small ring: thinner stroke, number only. */
  compact?: boolean;
  /** Ring only, for tiny sizes next to a text label. */
  hideLabel?: boolean;
  /** "light" = on maroon backgrounds, "dark" = on ivory cards. */
  tone?: "light" | "dark";
  className?: string;
}) {
  const reduce = useReducedMotion();
  const stroke = compact ? 6 : 10;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const value = Math.max(0, Math.min(100, percent));

  return (
    <div
      role="img"
      aria-label={`Profile ${value}% complete`}
      className={cn("relative inline-flex shrink-0 items-center justify-center", className)}
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden="true">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          className={tone === "light" ? "stroke-white/15" : "stroke-muted"}
        />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          stroke="var(--gold)"
          strokeDasharray={c}
          // Same starting value on server and client (the server can't know the motion setting);
          // with reduced motion the ring simply jumps to its value.
          initial={{ strokeDashoffset: c }}
          animate={{ strokeDashoffset: c * (1 - value / 100) }}
          transition={reduce ? { duration: 0 } : { duration: 1.2, ease: [0.22, 1, 0.36, 1], delay: 0.2 }}
        />
      </svg>
      {hideLabel ? null : (
      <span className="absolute inset-0 flex flex-col items-center justify-center">
        <span
          className={cn(
            "font-heading leading-none font-semibold",
            compact ? "text-base" : "text-4xl",
            tone === "light" ? "text-white" : "text-foreground",
          )}
        >
          {value}%
        </span>
        {compact ? null : (
          <span
            className={cn(
              "mt-1 text-[0.68rem] font-semibold tracking-[0.16em] uppercase",
              tone === "light" ? "text-gold-soft" : "text-muted-foreground",
            )}
          >
            complete
          </span>
        )}
      </span>
      )}
    </div>
  );
}
