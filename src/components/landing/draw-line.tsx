"use client";

import { motion } from "motion/react";

/** A dashed gold thread that draws itself across the steps when scrolled into view. */
export function DrawLine({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 100 2" preserveAspectRatio="none" className={className} height="2">
      <motion.line
        x1="0"
        y1="1"
        x2="100"
        y2="1"
        stroke="var(--gold)"
        strokeWidth="2"
        strokeDasharray="1.2 1.2"
        vectorEffect="non-scaling-stroke"
        initial={{ pathLength: 0 }}
        whileInView={{ pathLength: 1 }}
        viewport={{ once: true, margin: "0px 0px -20% 0px" }}
        transition={{ duration: 1.4, ease: "easeInOut" }}
      />
    </svg>
  );
}
